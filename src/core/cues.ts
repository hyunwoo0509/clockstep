import type { Cue } from './types.js';

const SCALE = [0, 2, 4, 7, 9];

export function clamp01(t: number): number {
  if (t < 0) return 0;
  if (t > 1) return 1;
  return t;
}

/** Map a number onto a pentatonic scale so cues stay consonant. */
export function pitchFor(value: number, min: number, max: number): number {
  const span = max - min;
  const t = span === 0 ? 0.5 : clamp01((value - min) / span);
  const step = Math.round(t * 14);
  const midi = 60 + Math.floor(step / 5) * 12 + SCALE[step % 5];
  return 440 * 2 ** ((midi - 69) / 12);
}

export function fanfare(): Cue {
  const root = 523.25;
  return {
    freqs: [root, root * 1.25, root * 1.5, root * 2],
    wave: 'square',
    note: 0.09,
    gain: 0.15,
    priority: 6,
  };
}

export function blip(freq: number, wave: Cue['wave'], priority: number, gain = 0.16): Cue {
  return { freqs: [freq], wave, note: wave === 'triangle' ? 0.09 : 0.06, gain, priority };
}

export function pair(a: number, b: number, min: number, max: number, priority: number): Cue {
  return {
    freqs: [pitchFor(a, min, max), pitchFor(b, min, max)],
    wave: 'square',
    note: priority >= 4 ? 0.09 : 0.065,
    gain: priority >= 4 ? 0.2 : 0.16,
    priority,
  };
}

export function betterCue(current: Cue | null, next: Cue | null): Cue | null {
  if (!next) return current;
  if (!current || next.priority >= current.priority) return next;
  return current;
}
