import type { Player } from './usePlayer.js';

const SPEEDS = [0.5, 1, 1.5, 2, 3];

export function Transport({ player, count, caption }: { player: Player; count: number; caption: string }) {
  return (
    <div className="transport">
      <p className="caption" aria-live="polite">
        {caption}
      </p>
      <div className="transport-row">
        <button type="button" onClick={() => player.step(-1)} aria-label="Step back">
          Back
        </button>
        <button type="button" className="primary" onClick={player.toggle}>
          {player.playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={() => player.step(1)} aria-label="Step forward">
          Step
        </button>
        <label className="speed">
          Speed
          <select value={player.speed} onChange={(event) => player.setSpeed(Number(event.target.value))}>
            {SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {speed}x
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="scrub">
        <span className="sr">
          Step {player.index + 1} of {count}
        </span>
        <input
          type="range"
          min={0}
          max={Math.max(0, count - 1)}
          value={Math.min(player.index, Math.max(0, count - 1))}
          onChange={(event) => player.scrub(Number(event.target.value))}
          aria-valuetext={caption}
        />
      </label>
    </div>
  );
}
