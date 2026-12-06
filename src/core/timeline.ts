import type { Frame } from './types.js';
import { fanfare } from './cues.js';
import { scheduleCue, type Note } from '../audio/synth.js';

export const FPS = 30;
export const INTRO_SEC = 1.15;
export const OUTRO_SEC = 1.85;

export function frameDurationMs(frame: Frame | undefined, speed: number): number {
  const base = frame?.cue && frame.cue.freqs.length >= 3 ? 780 : 520;
  return Math.max(80, base / speed);
}

export interface Span {
  t0: number;
  t1: number;
}

export interface Timeline {
  fps: number;
  intro: number;
  outro: number;
  playEnd: number;
  total: number;
  spans: Span[];
  notes: Note[];
}

export function buildTimeline(frames: Frame[], speed: number): Timeline {
  const notes: Note[] = [];
  const spans: Span[] = [];
  let cursor = INTRO_SEC;
  notes.push(...scheduleCue(fanfare(), 0.08));
  for (const frame of frames) {
    const duration = frameDurationMs(frame, speed) / 1000;
    spans.push({ t0: cursor, t1: cursor + duration });
    if (frame.cue) notes.push(...scheduleCue(frame.cue, cursor + 0.02));
    cursor += duration;
  }
  const playEnd = cursor;
  notes.push(...scheduleCue(fanfare(), playEnd + 0.1));
  return {
    fps: FPS,
    intro: INTRO_SEC,
    outro: OUTRO_SEC,
    playEnd,
    total: playEnd + OUTRO_SEC,
    spans,
    notes,
  };
}

export type ReelMoment =
  | { phase: 'intro'; sub: number }
  | { phase: 'play'; index: number; anim: number }
  | { phase: 'outro'; sub: number };

export function locate(timeline: Timeline, time: number): ReelMoment {
  if (time < timeline.intro || timeline.spans.length === 0) {
    return { phase: 'intro', sub: timeline.intro === 0 ? 1 : time / timeline.intro };
  }
  if (time >= timeline.playEnd) {
    return { phase: 'outro', sub: (time - timeline.playEnd) / timeline.outro };
  }
  let index = timeline.spans.length - 1;
  for (let i = 0; i < timeline.spans.length; i++) {
    if (time < timeline.spans[i].t1) {
      index = i;
      break;
    }
  }
  const span = timeline.spans[index];
  const local = span.t1 === span.t0 ? 1 : (time - span.t0) / (span.t1 - span.t0);
  return { phase: 'play', index, anim: Math.min(1, local / 0.62) };
}

export function easeOut(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - (1 - x) ** 3;
}

/** Two indexes swapped their values and nothing else moved. */
export function detectValueSwap(prev: number[], next: number[]): [number, number] | null {
  if (prev.length !== next.length) return null;
  const diff: number[] = [];
  for (let i = 0; i < prev.length; i++) if (prev[i] !== next[i]) diff.push(i);
  if (diff.length !== 2) return null;
  const [i, j] = diff;
  if (prev[i] === next[j] && prev[j] === next[i]) return [i, j];
  return null;
}

export function playbackAnim(playing: boolean, elapsedMs: number, durationMs: number): number {
  if (!playing) return 1;
  return Math.min(1, elapsedMs / (durationMs * 0.62));
}
