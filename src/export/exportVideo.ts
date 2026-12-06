import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { renderNotes } from '../audio/synth.js';
import { FPS } from '../core/timeline.js';
import { drawReel } from '../render/drawReel.js';
import { planReel, reelFrameCount, type ReelSection } from './reel.js';

export interface ExportRequest {
  sections: ReelSection[];
  speed: number;
  handle: string;
  onProgress?: (ratio: number, label: string) => void;
}

export interface ExportFile {
  blob: Blob;
  filename: string;
  mime: string;
}

const VIDEO_CODECS = ['avc1.640028', 'avc1.4D4028', 'avc1.42E028', 'avc1.42001f'];

async function pickVideoCodec(): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of VIDEO_CODECS) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: 1080,
        height: 1920,
        bitrate: 5_000_000,
        framerate: FPS,
        avc: { format: 'avc' },
      });
      if (support.supported) return codec;
    } catch {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec,
          width: 1080,
          height: 1920,
          bitrate: 5_000_000,
          framerate: FPS,
        });
        if (support.supported) return codec;
      } catch {
        /* Try the next codec string. */
      }
    }
  }
  return null;
}

async function canAac(): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 1,
      bitrate: 96_000,
    });
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

function canvas2d(): { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(1080, 1920);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) return { canvas, ctx: ctx as unknown as CanvasRenderingContext2D };
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D is not available.');
  return { canvas, ctx };
}

async function exportMp4(request: ExportRequest, codec: string): Promise<ExportFile> {
  const plan = planReel(request.sections, request.speed, request.handle);
  const { canvas, ctx } = canvas2d();
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: 1080, height: 1920, frameRate: FPS },
    audio: { codec: 'aac', numberOfChannels: 1, sampleRate: 48000 },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  const errors: string[] = [];
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => errors.push(error.message),
  });
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (error) => errors.push(error.message),
  });
  videoEncoder.configure({
    codec,
    width: 1080,
    height: 1920,
    bitrate: 5_000_000,
    framerate: FPS,
    avc: { format: 'avc' },
    latencyMode: 'quality',
  });
  audioEncoder.configure({
    codec: 'mp4a.40.2',
    numberOfChannels: 1,
    sampleRate: 48000,
    bitrate: 96_000,
  });

  const pcm = renderNotes(plan.notes, plan.total, 48000);
  const packet = 1024;
  for (let offset = 0; offset < pcm.length; offset += packet) {
    const data = new Float32Array(packet);
    data.set(pcm.subarray(offset, Math.min(pcm.length, offset + packet)));
    const audio = new AudioData({
      format: 'f32-planar',
      sampleRate: 48000,
      numberOfFrames: packet,
      numberOfChannels: 1,
      timestamp: Math.round((offset / 48000) * 1_000_000),
      data,
    });
    audioEncoder.encode(audio);
    audio.close();
  }

  const frames = reelFrameCount(plan.total);
  for (let index = 0; index < frames; index++) {
    const time = index / FPS;
    drawReel(ctx, 1080, 1920, plan.sample(time));
    const timestamp = Math.round((index * 1_000_000) / FPS);
    const video = new VideoFrame(canvas, { timestamp, duration: Math.round(1_000_000 / FPS) });
    videoEncoder.encode(video, { keyFrame: index % 30 === 0 });
    video.close();
    if (index % 3 === 0) {
      request.onProgress?.(index / frames, 'Encoding MP4');
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (errors.length) throw new Error(errors[0]);
  }
  await videoEncoder.flush();
  await audioEncoder.flush();
  if (errors.length) throw new Error(errors[0]);
  muxer.finalize();
  const buffer = target.buffer;
  return {
    blob: new Blob([buffer], { type: 'video/mp4' }),
    filename: 'clockstep-reel.mp4',
    mime: 'video/mp4',
  };
}

async function exportRecorder(request: ExportRequest): Promise<ExportFile> {
  const plan = planReel(request.sections, request.speed, request.handle);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available.');
  const stream = canvas.captureStream(FPS);
  const audioCtx = new AudioContext();
  const destination = audioCtx.createMediaStreamDestination();
  const pcm = renderNotes(plan.notes, plan.total, audioCtx.sampleRate);
  const buffer = audioCtx.createBuffer(1, pcm.length, audioCtx.sampleRate);
  buffer.getChannelData(0).set(pcm);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(destination);
  source.start();
  const combined = new MediaStream([...stream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((item) =>
    MediaRecorder.isTypeSupported(item),
  );
  const recorder = new MediaRecorder(combined, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start(200);
  const started = performance.now();
  while ((performance.now() - started) / 1000 < plan.total) {
    const elapsed = (performance.now() - started) / 1000;
    drawReel(ctx, 1080, 1920, plan.sample(elapsed));
    request.onProgress?.(Math.min(1, elapsed / plan.total), 'Recording');
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  }
  drawReel(ctx, 1080, 1920, plan.sample(plan.total - 0.001));
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  await audioCtx.close();
  const type = mime ?? 'video/webm';
  return {
    blob: new Blob(chunks, { type }),
    filename: type.includes('mp4') ? 'clockstep-reel.mp4' : 'clockstep-reel.webm',
    mime: type,
  };
}

/**
 * Prefer H.264 + AAC MP4 (WebCodecs + mp4-muxer), which Instagram accepts.
 * Chrome and Edge support this path. Safari often does. Firefox may fall back
 * to a realtime WebM recording via canvas.captureStream and MediaRecorder.
 */
export async function exportReel(request: ExportRequest): Promise<ExportFile> {
  const codec = await pickVideoCodec();
  if (codec && (await canAac())) {
    try {
      return await exportMp4(request, codec);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      request.onProgress?.(0, `MP4 encoder failed (${message}). Falling back to a realtime recording.`);
    }
  }
  return exportRecorder(request);
}
