import type { Frame } from '../core/types.js';
import { drawBoard } from './drawBoard.js';
import { fill, palette, setFont, wrap, type Paint } from './palette.js';

export interface ReelPlay {
  phase: 'play';
  hook: string;
  approach: string;
  frame: Frame;
  prev: Frame | null;
  anim: number;
  step: number;
  total: number;
}

export type ReelSlide =
  | { phase: 'intro'; hook: string; sub: number }
  | ReelPlay
  | { phase: 'divider'; approach: string; steps: number; sub: number }
  | { phase: 'outro'; lines: string[]; handle: string; sub: number };

function corners(ctx: Paint, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = palette.amber;
  const arm = 28;
  const thick = 4;
  const marks = [
    [x, y, arm, thick],
    [x, y, thick, arm],
    [x + w - arm, y, arm, thick],
    [x + w - thick, y, thick, arm],
    [x, y + h - thick, arm, thick],
    [x, y + h - arm, thick, arm],
    [x + w - arm, y + h - thick, arm, thick],
    [x + w - thick, y + h - arm, thick, arm],
  ];
  for (const mark of marks) ctx.fillRect(mark[0], mark[1], mark[2], mark[3]);
}

function centered(ctx: Paint, lines: string[], y: number, width: number, size: number, color: string) {
  setFont(ctx, size);
  ctx.fillStyle = color;
  lines.forEach((line, index) => {
    const lineWidth = ctx.measureText(line).width;
    ctx.fillText(line, (width - lineWidth) / 2, y + index * (size + 12));
  });
}

export function drawReel(ctx: Paint, width: number, height: number, slide: ReelSlide) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width / 1080, height / 1920);
  const offsetX = (width - 1080 * scale) / 2;
  const offsetY = (height - 1920 * scale) / 2;
  ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  try {
    paintReel(ctx, slide);
  } finally {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

function paintReel(ctx: Paint, slide: ReelSlide) {
  const w = 1080;
  const h = 1920;
  fill(ctx, palette.bg, { x: 0, y: 0, w, h });
  ctx.fillStyle = 'rgba(240, 162, 2, 0.05)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  fill(ctx, palette.amber, { x: 0, y: 0, w, h: 8 });

  if (slide.phase === 'intro') {
    setFont(ctx, 16);
    ctx.fillStyle = palette.amber;
    const kicker = 'CLOCKSTEP';
    ctx.fillText(kicker, (w - ctx.measureText(kicker).width) / 2, 620);
    setFont(ctx, 28);
    const lines = wrap(ctx, slide.hook, 860).slice(0, 4);
    centered(ctx, lines, 720, w, 28, palette.cream);
    setFont(ctx, 14);
    ctx.fillStyle = palette.muted;
    const sub = 'VERIFIED SOLUTION';
    ctx.fillText(sub, (w - ctx.measureText(sub).width) / 2, 980);
    return;
  }

  if (slide.phase === 'divider') {
    setFont(ctx, 16);
    ctx.fillStyle = palette.amber;
    const kicker = 'NEXT APPROACH';
    ctx.fillText(kicker, (w - ctx.measureText(kicker).width) / 2, 760);
    setFont(ctx, 26);
    const lines = wrap(ctx, slide.approach.toUpperCase(), 860).slice(0, 3);
    centered(ctx, lines, 840, w, 26, palette.cream);
    setFont(ctx, 16);
    ctx.fillStyle = palette.mint;
    const steps = `${slide.steps} STEPS`;
    ctx.fillText(steps, (w - ctx.measureText(steps).width) / 2, 1040);
    return;
  }

  if (slide.phase === 'outro') {
    setFont(ctx, 16);
    ctx.fillStyle = palette.amber;
    const kicker = slide.handle || 'CLOCKSTEP';
    ctx.fillText(kicker, (w - ctx.measureText(kicker).width) / 2, 700);
    setFont(ctx, 18);
    centered(ctx, slide.lines.slice(0, 6), 820, w, 18, palette.cream);
    setFont(ctx, 14);
    ctx.fillStyle = palette.muted;
    const end = 'TRACE TO FRAME TO REEL';
    ctx.fillText(end, (w - ctx.measureText(end).width) / 2, 1180);
    return;
  }

  setFont(ctx, 14);
  ctx.fillStyle = palette.amber;
  ctx.fillText(slide.approach.toUpperCase().slice(0, 28), 72, 48);
  setFont(ctx, 22);
  const hookLines = wrap(ctx, slide.hook, 920).slice(0, 2);
  hookLines.forEach((line, index) => {
    ctx.fillStyle = palette.cream;
    ctx.fillText(line, 72, 90 + index * 36);
  });
  const boardTop = 180;
  const board = { x: 56, y: boardTop, w: 968, h: 1120 };
  corners(ctx, board.x, board.y, board.w, board.h);
  drawBoard(ctx, slide.frame.board, slide.prev?.board ?? null, slide.anim, {
    x: board.x + 18,
    y: board.y + 18,
    w: board.w - 36,
    h: board.h - 36,
  });
  const card = { x: 56, y: 1340, w: 968, h: 420 };
  fill(ctx, palette.panel, card);
  setFont(ctx, 18);
  const caption = wrap(ctx, slide.frame.caption, 880).slice(0, 6);
  caption.forEach((line, index) => {
    ctx.fillStyle = palette.cream;
    ctx.fillText(line, 88, 1380 + index * 36);
  });
  setFont(ctx, 14);
  ctx.fillStyle = palette.amber;
  const progress = `STEP ${slide.step} / ${slide.total}`;
  ctx.fillText(progress, 72, 1820);
  const barW = 700;
  fill(ctx, palette.line, { x: 320, y: 1824, w: barW, h: 14 });
  fill(ctx, palette.mint, { x: 320, y: 1824, w: Math.max(8, (barW * slide.step) / Math.max(1, slide.total)), h: 14 });
}
