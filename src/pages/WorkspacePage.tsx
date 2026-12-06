import { useEffect, useState } from 'react';
import type { CachedGeneration } from '../cache/types.js';
import { exportReel } from '../export/exportVideo.js';
import { Stage } from '../ui/Stage.js';
import { Transport } from '../ui/Transport.js';
import { usePlayer } from '../ui/usePlayer.js';
import type { Cue } from '../core/types.js';
import type { Composer } from './HomePage.js';

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Card({
  generation,
  fresh,
  reel,
  onCue,
}: {
  generation: CachedGeneration;
  fresh: boolean;
  reel: boolean;
  onCue: (cue: Cue | null) => void;
}) {
  const player = usePlayer(generation.trace.frames, generation.id, onCue);
  const passed = generation.tests.filter((test) => test.passed).length;
  return (
    <article className="player-card">
      <header className="card-head">
        <div>
          <p className="kicker">{generation.approachLabel}</p>
          <h2>{generation.hook}</h2>
        </div>
        <div className="badges">
          <span className="badge">{generation.steps} steps</span>
          <span className="badge">{fresh ? 'New' : 'Cached'}</span>
          <span className="badge">
            {generation.provider}/{generation.model}
          </span>
        </div>
      </header>
      <p className="summary">
        {generation.summary} {generation.time} time, {generation.space} extra space. Tests {passed}/{generation.tests.length}.
      </p>
      <Stage
        frames={generation.trace.frames}
        player={player}
        mode={reel ? 'reel' : 'board'}
        hook={generation.hook}
        approach={generation.approachLabel}
      />
      <Transport
        player={player}
        count={generation.trace.frames.length}
        caption={generation.trace.frames[player.index]?.caption ?? ''}
      />
      <details>
        <summary>Solution code</summary>
        <pre>{generation.code}</pre>
      </details>
    </article>
  );
}

export function WorkspacePage({
  problemText,
  generations,
  failures,
  status,
  running,
  freshIds,
  endCard,
  onRegenerate,
  onCue,
  composer,
  onChange,
  onSaveVideo,
  onLoadVideo,
}: {
  problemText: string;
  generations: CachedGeneration[];
  failures: { label: string; message: string }[];
  status: string;
  running: boolean;
  freshIds: string[];
  endCard: string;
  onRegenerate: () => void;
  onCue: (cue: Cue | null) => void;
  composer: Composer;
  onChange: (next: Composer) => void;
  onSaveVideo?: (id: string, blob: Blob) => void;
  onLoadVideo?: (id: string) => Promise<Blob | null>;
}) {
  const [reel, setReel] = useState(false);
  const [exportSpeed, setExportSpeed] = useState(2);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState('');
  const [lastVideo, setLastVideo] = useState<Blob | null>(null);
  const primaryId = generations[0]?.id;

  useEffect(() => {
    if (!onLoadVideo || !primaryId) return;
    let cancel = false;
    onLoadVideo(primaryId).then((blob) => {
      if (!cancel) setLastVideo(blob);
    });
    return () => {
      cancel = true;
    };
  }, [onLoadVideo, primaryId]);

  const exportAll = async () => {
    if (!generations.length) return;
    setExporting(true);
    setExportNote('Starting export');
    try {
      const file = await exportReel({
        sections: generations.map((generation) => ({
          approach: generation.approachLabel,
          hook: generation.hook,
          frames: generation.trace.frames,
        })),
        speed: exportSpeed,
        handle: endCard,
        onProgress: (ratio, label) => setExportNote(`${label} ${Math.round(ratio * 100)}%`),
      });
      download(file.blob, file.filename);
      if (generations[0]) onSaveVideo?.(generations[0].id, file.blob);
      setLastVideo(file.blob);
      setExportNote(`Saved ${file.filename}. ${file.mime === 'video/mp4' ? 'MP4 via WebCodecs.' : 'WebM fallback. MP4 needs WebCodecs H.264 + AAC (Chrome, Edge, and recent Safari).'}`);
    } catch (error) {
      setExportNote(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <main className="workspace">
      <aside className="side">
        <p className="kicker">Workspace</p>
        <h1>{generations[0]?.problemTitle ?? 'Solution'}</h1>
        <p className="problem-text">{problemText}</p>
        {generations.length > 1 && (
          <ul className="compare">
            {generations.map((generation) => (
              <li key={generation.id}>
                <strong>{generation.approachLabel}</strong>
                <span>{generation.steps} steps</span>
                <span>
                  {generation.provider}/{generation.model}
                </span>
              </li>
            ))}
          </ul>
        )}
        <label className="stack">
          Model for a new run
          <input value={composer.model} onChange={(event) => onChange({ ...composer, model: event.target.value })} />
        </label>
        <button type="button" onClick={onRegenerate} disabled={running}>
          {running ? status : 'Regenerate (choose model)'}
        </button>
        <p className="status" role="status">
          {running ? status : failures.length ? 'Finished with errors' : 'Ready'}
        </p>
        {failures.map((failure) => (
          <pre key={failure.label} className="error">
            {failure.label}
            {'\n'}
            {failure.message}
          </pre>
        ))}
        <label className="check">
          <input type="checkbox" checked={reel} onChange={(event) => setReel(event.target.checked)} />
          Preview the vertical reel frame
        </label>
        <label>
          Export speed
          <select value={exportSpeed} onChange={(event) => setExportSpeed(Number(event.target.value))}>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={3}>3x</option>
          </select>
        </label>
        <button type="button" className="primary" onClick={exportAll} disabled={exporting || generations.length === 0}>
          {exporting ? 'Exporting' : generations.length > 1 ? 'Export comparison reel' : 'Export MP4'}
        </button>
        {lastVideo && (
          <button
            type="button"
            onClick={() => download(lastVideo, lastVideo.type.includes('webm') ? 'clockstep-reel.webm' : 'clockstep-reel.mp4')}
          >
            Download last export
          </button>
        )}
        {exportNote && <p className="hint">{exportNote}</p>}
        <p className="hint">
          The file is 1080x1920 with chiptune. Comparison reels play approaches back to back and end with step counts. Chrome and Edge write MP4. Other browsers may record WebM.
        </p>
      </aside>
      <section className={generations.length > 1 ? 'stage-column many' : 'stage-column'}>
        {generations.length === 0 && !running && (
          <p className="empty">Nothing verified yet. Fix the error, try another model, or open a demo from the home page.</p>
        )}
        {generations.map((generation) => (
          <Card
            key={generation.id}
            generation={generation}
            fresh={freshIds.includes(generation.id)}
            reel={reel}
            onCue={onCue}
          />
        ))}
      </section>
    </main>
  );
}
