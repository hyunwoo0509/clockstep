import { scheduleCue } from './synth.js';
import type { Cue } from '../core/types.js';

/**
 * Live playback uses the same note schedule as the offline renderer.
 * The speaker bus is separate from any recorder tap the exporter opens.
 */
export class Chiptune {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;

  private context(): AudioContext {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  resume() {
    this.context();
  }

  play(cue: Cue | null) {
    if (!cue || this.muted) return;
    const ctx = this.context();
    const master = this.master;
    if (!master) return;
    const notes = scheduleCue(cue, ctx.currentTime + 0.012);
    for (const note of notes) this.trigger(ctx, master, note.freq, note.wave, note.start, note.dur, note.gain);
  }

  private trigger(
    ctx: AudioContext,
    master: GainNode,
    freq: number,
    wave: Cue['wave'],
    when: number,
    dur: number,
    gain: number,
  ) {
    const amp = ctx.createGain();
    amp.connect(master);
    const peak = Math.max(0.0001, gain);
    amp.gain.setValueAtTime(0.0001, when);
    amp.gain.exponentialRampToValueAtTime(peak, when + Math.min(0.02, dur * 0.3));
    amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    if (wave === 'noise') {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer(ctx);
      source.connect(amp);
      source.start(when);
      source.stop(when + dur);
      return;
    }
    const osc = ctx.createOscillator();
    osc.type = wave === 'triangle' ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(freq, when);
    osc.connect(amp);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const length = Math.floor(ctx.sampleRate * 0.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let x = 0x12345678;
    for (let i = 0; i < length; i++) {
      x = Math.imul(x ^ (x >>> 13), 1274126177);
      data[i] = ((x >>> 0) / 4294967295) * 2 - 1;
    }
    this.noise = buffer;
    return buffer;
  }
}
