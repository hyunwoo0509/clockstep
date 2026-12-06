import { reduceEvents } from './reduce.js';
import type { Frame, Trace, VizEvent } from './types.js';

export function validateTrace(events: VizEvent[]): Trace {
  if (!Array.isArray(events) || events.length === 0) {
    throw new Error('The solution produced no instrumentation events.');
  }
  const frames = reduceEvents(events);
  if (frames.length === 0) throw new Error('The solution never called viz.caption.');
  for (const frame of frames) {
    if (!frame.caption.trim()) throw new Error('A frame is missing its caption.');
  }
  return { events, frames };
}

export function countSteps(frames: Frame[]): number {
  return frames.length;
}
