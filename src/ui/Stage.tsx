import { useEffect, useRef } from 'react';
import { drawBoard } from '../render/drawBoard.js';
import { drawReel } from '../render/drawReel.js';
import type { Frame } from '../core/types.js';
import type { Player } from './usePlayer.js';

export function Stage({
  frames,
  player,
  mode,
  hook,
  approach,
}: {
  frames: Frame[];
  player: Player;
  mode: 'board' | 'reel';
  hook: string;
  approach: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef(frames);
  framesRef.current = frames;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let last = performance.now();

    const paint = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const bitmapW = Math.max(1, Math.floor(width * dpr));
      const bitmapH = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== bitmapW || canvas.height !== bitmapH) {
        canvas.width = bitmapW;
        canvas.height = bitmapH;
      }
      ctx.imageSmoothingEnabled = false;
      const currentFrames = framesRef.current;
      const index = Math.min(player.indexRef.current, Math.max(0, currentFrames.length - 1));
      const frame = currentFrames[index];
      if (!frame) return;
      const prev = index > 0 ? currentFrames[index - 1] : null;
      const anim = player.playingRef.current ? player.animRef.current : 1;
      if (mode === 'reel') {
        drawReel(ctx, bitmapW, bitmapH, {
          phase: 'play',
          hook,
          approach,
          frame,
          prev,
          anim,
          step: index + 1,
          total: currentFrames.length,
        });
      } else {
        drawBoard(ctx, frame.board, prev?.board ?? null, anim, { x: 0, y: 0, w: bitmapW, h: bitmapH });
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(48, now - last);
      last = now;
      if (player.playingRef.current) player.advance(dt);
      paint();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const observer = new ResizeObserver(() => paint());
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [player, mode, hook, approach]);

  return <canvas ref={canvasRef} className={mode === 'reel' ? 'stage stage-reel' : 'stage'} aria-label="Algorithm frame" />;
}
