import { fanfare } from '../core/cues.js';
import { scheduleCue, type Note } from '../audio/synth.js';
import { frameDurationMs, FPS } from '../core/timeline.js';
import type { Frame } from '../core/types.js';
import type { ReelSlide } from '../render/drawReel.js';

export interface ReelSection {
  approach: string;
  hook: string;
  frames: Frame[];
}

export interface ReelPlan {
  total: number;
  notes: Note[];
  sample: (time: number) => ReelSlide;
}

const INTRO = 1.15;
const DIVIDER = 1.2;
const OUTRO = 2;

export function planReel(sections: ReelSection[], speed: number, handle: string): ReelPlan {
  const playable = sections.filter((section) => section.frames.length > 0);
  interface Piece {
    start: number;
    end: number;
    slide: (time: number) => ReelSlide;
  }
  const pieces: Piece[] = [];
  const notes: Note[] = [];
  let cursor = 0;
  const push = (duration: number, slide: (time: number) => ReelSlide, cueAtStart?: Note[]) => {
    const start = cursor;
    cursor += duration;
    pieces.push({ start, end: cursor, slide });
    if (cueAtStart) notes.push(...cueAtStart);
  };

  const hook = playable[0]?.hook ?? 'CLOCKSTEP';
  push(INTRO, () => ({ phase: 'intro', hook, sub: 0 }), scheduleCue(fanfare(), 0.08));

  playable.forEach((section) => {
    if (playable.length > 1) {
      push(DIVIDER, () => ({
        phase: 'divider',
        approach: section.approach,
        steps: section.frames.length,
        sub: 0,
      }));
    }
    section.frames.forEach((frame, frameIndex) => {
      const duration = frameDurationMs(frame, speed) / 1000;
      const start = cursor;
      if (frame.cue) notes.push(...scheduleCue(frame.cue, start + 0.02));
      push(duration, (time) => {
        const local = duration === 0 ? 1 : (time - start) / duration;
        return {
          phase: 'play',
          hook: section.hook,
          approach: section.approach,
          frame,
          prev: frameIndex > 0 ? section.frames[frameIndex - 1] : null,
          anim: Math.min(1, local / 0.62),
          step: frameIndex + 1,
          total: section.frames.length,
        };
      });
    });
  });

  const lines = playable.map((section) => `${section.approach.toUpperCase()}  ${section.frames.length} STEPS`);
  if (lines.length === 0) lines.push('NOTHING TO PLAY');
  push(OUTRO, () => ({ phase: 'outro', lines, handle, sub: 0 }), scheduleCue(fanfare(), cursor + 0.08));

  return {
    total: cursor,
    notes,
    sample: (time) => {
      const piece = pieces.find((item) => time < item.end) ?? pieces[pieces.length - 1];
      return piece.slide(Math.max(0, time));
    },
  };
}

export function reelFrameCount(totalSeconds: number): number {
  return Math.max(1, Math.ceil(totalSeconds * FPS));
}
