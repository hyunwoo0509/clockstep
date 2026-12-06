import { useEffect, useRef, useState } from 'react';
import { frameDurationMs } from '../core/timeline.js';
import type { Cue, Frame } from '../core/types.js';

export interface Player {
  index: number;
  playing: boolean;
  speed: number;
  indexRef: { current: number };
  playingRef: { current: boolean };
  animRef: { current: number };
  advance: (dt: number) => void;
  toggle: () => void;
  step: (delta: number) => void;
  scrub: (index: number) => void;
  setSpeed: (speed: number) => void;
}

export function usePlayer(frames: Frame[], resetKey: string, onCue?: (cue: Cue | null) => void): Player {
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const onCueRef = useRef(onCue);
  onCueRef.current = onCue;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeedState] = useState(1);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  const elapsedRef = useRef(0);
  const animRef = useRef(1);

  useEffect(() => {
    indexRef.current = 0;
    playingRef.current = false;
    elapsedRef.current = 0;
    animRef.current = 1;
    setIndex(0);
    setPlaying(false);
  }, [resetKey]);

  const advance = (dt: number) => {
    if (!playingRef.current) return;
    const frame = framesRef.current[indexRef.current];
    const duration = frameDurationMs(frame, speedRef.current);
    elapsedRef.current += dt;
    animRef.current = Math.min(1, elapsedRef.current / (duration * 0.62));
    if (elapsedRef.current < duration) return;
    if (indexRef.current >= framesRef.current.length - 1) {
      playingRef.current = false;
      animRef.current = 1;
      setPlaying(false);
      return;
    }
    indexRef.current += 1;
    elapsedRef.current = 0;
    animRef.current = 0;
    setIndex(indexRef.current);
    onCueRef.current?.(framesRef.current[indexRef.current]?.cue ?? null);
  };

  const pause = () => {
    playingRef.current = false;
    animRef.current = 1;
    setPlaying(false);
  };

  return {
    index,
    playing,
    speed,
    indexRef,
    playingRef,
    animRef,
    advance,
    toggle: () => {
      if (playingRef.current) {
        pause();
        return;
      }
      if (indexRef.current >= framesRef.current.length - 1) {
        indexRef.current = 0;
        setIndex(0);
      }
      elapsedRef.current = 0;
      animRef.current = 0;
      playingRef.current = true;
      setPlaying(true);
      onCueRef.current?.(framesRef.current[indexRef.current]?.cue ?? null);
    },
    step: (delta: number) => {
      pause();
      const next = Math.min(framesRef.current.length - 1, Math.max(0, indexRef.current + delta));
      indexRef.current = next;
      animRef.current = 1;
      setIndex(next);
      if (delta > 0) onCueRef.current?.(framesRef.current[next]?.cue ?? null);
    },
    scrub: (next: number) => {
      pause();
      const clamped = Math.min(framesRef.current.length - 1, Math.max(0, next));
      indexRef.current = clamped;
      animRef.current = 1;
      setIndex(clamped);
    },
    setSpeed: (value: number) => {
      speedRef.current = value;
      setSpeedState(value);
    },
  };
}
