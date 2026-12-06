import { describe, expect, it } from 'vitest';
import { planReel } from '../export/reel.js';
import { demoEntries } from '../demos/catalog.js';
import { renderNotes, rms } from './synth.js';

describe('chiptune and reel timing', () => {
  it('renders a deterministic non-silent buffer', () => {
    const entry = demoEntries().find((item) => item.approachId === 'binary-search');
    if (!entry) throw new Error('missing demo');
    const plan = planReel([{ approach: entry.approachLabel, hook: entry.hook, frames: entry.trace.frames }], 3, 'CLOCKSTEP');
    const samples = renderNotes(plan.notes, plan.total, 8000);
    const again = renderNotes(plan.notes, plan.total, 8000);
    expect(rms(samples)).toBeGreaterThan(0.01);
    expect(samples[100]).toBe(again[100]);
    expect(plan.total).toBeGreaterThan(2);
    expect(plan.sample(0).phase).toBe('intro');
    expect(plan.sample(plan.total - 0.05).phase).toBe('outro');
  });
});
