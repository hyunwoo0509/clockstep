import type { Cue, Wave } from '../core/types.js';

export interface Note {
  freq: number;
  wave: Wave;
  /** Seconds from the start of the buffer or audio context. */
  start: number;
  dur: number;
  gain: number;
}

export function scheduleCue(cue: Cue, start: number): Note[] {
  const gap = cue.note * 0.92;
  return cue.freqs.map((freq, index) => ({
    freq,
    wave: cue.wave,
    start: start + index * gap,
    dur: cue.note,
    gain: cue.gain,
  }));
}

export function hashNoise(i: number): number {
  let x = Math.imul(i + 1, 374761393);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return ((x >>> 0) / 4294967295) * 2 - 1;
}

export function bandLimitedSquare(freq: number, t: number): number {
  const phase = 2 * Math.PI * freq * t;
  let sum = 0;
  for (let k = 1; k <= 7; k += 2) sum += Math.sin(phase * k) / k;
  return sum * 0.55;
}

export function triangleWave(freq: number, t: number): number {
  const p = (freq * t) % 1;
  return (4 * Math.abs(p - 0.5) - 1) * 0.85;
}

function envelope(i: number, n: number): number {
  const attack = Math.max(1, Math.min(48, Math.floor(n * 0.12)));
  const release = Math.max(1, Math.min(Math.floor(n * 0.42), n - 1));
  if (i < attack) return i / attack;
  if (i > n - release) return Math.max(0, (n - i) / release);
  return 1;
}

/** Deterministic chiptune mix. The exporter and the unit tests share this buffer. */
export function renderNotes(notes: Note[], duration: number, sampleRate: number): Float32Array {
  const length = Math.max(1, Math.ceil(duration * sampleRate));
  const out = new Float32Array(length);
  for (const note of notes) {
    const start = Math.floor(note.start * sampleRate);
    const count = Math.max(1, Math.floor(note.dur * sampleRate));
    for (let i = 0; i < count; i++) {
      const index = start + i;
      if (index < 0 || index >= length) continue;
      const t = i / sampleRate;
      let sample = 0;
      if (note.wave === 'square') sample = bandLimitedSquare(note.freq, t);
      else if (note.wave === 'triangle') sample = triangleWave(note.freq, t);
      else sample = hashNoise(index + Math.floor(note.freq * 10));
      out[index] += sample * envelope(i, count) * note.gain;
    }
  }
  for (let i = 0; i < length; i++) out[i] = Math.tanh(out[i] * 1.35);
  return out;
}

export function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}
