export const palette = {
  bg: '#12160e',
  panel: '#1c2618',
  panel2: '#273222',
  line: '#3a4a36',
  amber: '#f0a202',
  cream: '#f4ecd8',
  mint: '#7dffb3',
  coral: '#ff5a36',
  sky: '#79c0ff',
  lime: '#d6ff4a',
  muted: '#8d8268',
  ink: '#0c0f0b',
  wall: '#4a3428',
} as const;

export const PIXEL = '"Press Start 2P", ui-monospace, monospace';

export function roleColor(role: string): string {
  switch (role) {
    case 'compare':
    case 'active':
    case 'window':
    case 'frontier':
      return palette.sky;
    case 'swap':
    case 'write':
    case 'current':
      return palette.coral;
    case 'sorted':
    case 'found':
    case 'path':
    case 'tree':
      return palette.mint;
    case 'pivot':
      return palette.lime;
    case 'discarded':
    case 'visited':
      return palette.muted;
    case 'consider':
      return palette.sky;
    default:
      return palette.amber;
  }
}

export type Paint = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function fill(ctx: Paint, color: string, rect: Rect) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(rect.x), Math.round(rect.y), Math.round(rect.w), Math.round(rect.h));
}

export function box(ctx: Paint, rect: Rect, fillColor: string, border: string = palette.line) {
  fill(ctx, border, rect);
  fill(ctx, fillColor, { x: rect.x + 3, y: rect.y + 3, w: rect.w - 6, h: rect.h - 6 });
}

export function setFont(ctx: Paint, size: number) {
  ctx.font = `${Math.max(8, size)}px ${PIXEL}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
}

export function wrap(ctx: Paint, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}
