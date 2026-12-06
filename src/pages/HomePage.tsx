import { useEffect, useRef } from 'react';
import { APPROACHES, type ApproachOption } from '../approaches.js';
import { demoEntries } from '../demos/catalog.js';
import type { HostedQuota } from '../cache/shared.js';
import { MIN_PROBLEM_CHARS } from '../core/types.js';
import { DEFAULT_HOSTED_MODEL, isHostedModel } from '../llm/hosted.js';
import type { ProviderId } from '../settings.js';
import { providers } from '../llm/providers.js';
import { Stage } from '../ui/Stage.js';
import { usePlayer } from '../ui/usePlayer.js';

export interface Composer {
  problemText: string;
  approachIds: string[];
  providerId: ProviderId;
  model: string;
  compareOn: boolean;
  compareProviderId: ProviderId;
  compareModel: string;
}

export function HomePage({
  composer,
  onChange,
  onGenerate,
  onOpenDemo,
  busy,
  approachOptions,
  suggestionNote,
  quota,
  formError,
  signedIn,
}: {
  composer: Composer;
  onChange: (next: Composer) => void;
  onGenerate: () => void;
  onOpenDemo: (problemId: string) => void;
  busy: boolean;
  approachOptions: ApproachOption[];
  suggestionNote: string;
  quota: HostedQuota | null;
  formError: string;
  signedIn: boolean;
}) {
  const provider = providers.find((item) => item.id === composer.providerId) ?? providers[0];
  const compareProvider = providers.find((item) => item.id === composer.compareProviderId) ?? providers[0];
  const preview = demoEntries().find((entry) => entry.approachId === 'hash-map') ?? demoEntries()[0];
  const player = usePlayer(preview.trace.frames, preview.id);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    player.toggle();
  }, [player]);

  const toggleApproach = (id: string) => {
    const option = approachOptions.find((item) => item.id === id) ?? APPROACHES.find((item) => item.id === id);
    if (option?.exclusive) {
      onChange({ ...composer, approachIds: [id] });
      return;
    }
    const withoutExclusive = composer.approachIds.filter((item) => {
      const known = approachOptions.find((option) => option.id === item) ?? APPROACHES.find((option) => option.id === item);
      return !known?.exclusive;
    });
    const next = withoutExclusive.includes(id) ? withoutExclusive.filter((item) => item !== id) : [...withoutExclusive, id].slice(0, 3);
    onChange({ ...composer, approachIds: next.length ? next : ['auto'] });
  };

  return (
    <main className="home">
      <section className="hero">
        <p className="kicker">Clockstep</p>
        <h1>Paste any coding problem, get a verified 8-bit animated video of the solution.</h1>
        <p className="lede">
          A model writes a solution against a small visualization API. Clockstep runs it in a sandbox, checks the tests,
          and plays the same trace you can export as a vertical reel. If the tests fail, you get the error instead of a
          fake animation.
        </p>
      </section>
      <div className="home-grid">
        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            onGenerate();
          }}
        >
          <label className="stack">
            Problem
            <textarea
              value={composer.problemText}
              maxLength={8000}
              rows={10}
              placeholder="Paste a problem. A LeetCode number or slug is remembered; otherwise Clockstep hashes the text and can reuse a near-duplicate from your library."
              onChange={(event) => onChange({ ...composer, problemText: event.target.value })}
            />
          </label>
          <fieldset>
            <legend>Approaches</legend>
            <div className="chips">
              {approachOptions.map((approach) => (
                <button
                  type="button"
                  key={approach.id}
                  className={composer.approachIds.includes(approach.id) ? 'chip on' : 'chip'}
                  aria-pressed={composer.approachIds.includes(approach.id)}
                  onClick={() => toggleApproach(approach.id)}
                  title={approach.blurb}
                >
                  {approach.label}
                </button>
              ))}
            </div>
            {suggestionNote && <p className="hint">{suggestionNote}</p>}
          </fieldset>
          <div className="model-grid">
            <label>
              Provider
              <select
                value={composer.providerId}
                onChange={(event) => {
                  const providerId = event.target.value as ProviderId;
                  const nextModel =
                    providerId === 'hosted' && !isHostedModel(composer.model.trim()) ? DEFAULT_HOSTED_MODEL : composer.model;
                  onChange({ ...composer, providerId, model: nextModel });
                }}
              >
                <option value="hosted">Free (hosted)</option>
                <optgroup label="Advanced">
                  {providers
                    .filter((item) => item.id !== 'hosted')
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>
            <label className="grow">
              Model id
              <input
                value={composer.model}
                placeholder={provider.suggestions[0]?.id ?? 'any model id'}
                onChange={(event) => onChange({ ...composer, model: event.target.value })}
              />
            </label>
          </div>
          <div className="suggestions">
            {provider.suggestions.map((suggestion) => (
              <button type="button" key={suggestion.id} className="texty" onClick={() => onChange({ ...composer, model: suggestion.id })}>
                {suggestion.id}
                <span>{suggestion.note}</span>
              </button>
            ))}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={composer.compareOn}
              onChange={(event) => onChange({ ...composer, compareOn: event.target.checked })}
            />
            Also generate with a second model
          </label>
          {composer.compareOn && (
            <div className="model-grid">
              <label>
                Second provider
                <select
                  value={composer.compareProviderId}
                  onChange={(event) => {
                    const compareProviderId = event.target.value as ProviderId;
                    const compareModel =
                      compareProviderId === 'hosted' && !isHostedModel(composer.compareModel.trim())
                        ? DEFAULT_HOSTED_MODEL
                        : composer.compareModel;
                    onChange({ ...composer, compareProviderId, compareModel });
                  }}
                >
                  <option value="hosted">Free (hosted)</option>
                  <optgroup label="Advanced">
                    {providers
                      .filter((item) => item.id !== 'hosted')
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </label>
              <label className="grow">
                Second model id
                <input
                  value={composer.compareModel}
                  placeholder={compareProvider.suggestions[0]?.id ?? 'any model id'}
                  onChange={(event) => onChange({ ...composer, compareModel: event.target.value })}
                />
              </label>
            </div>
          )}
          {formError && <p className="error">{formError}</p>}
          <button
            type="submit"
            className={busy ? 'primary big busy' : 'primary big'}
            disabled={busy || composer.problemText.trim().length < MIN_PROBLEM_CHARS}
          >
            {busy ? 'Working' : 'Generate reel'}
          </button>
          {busy && <p className="hint">Generating the reel. This can take a moment.</p>}
          {!busy && composer.problemText.trim().length < MIN_PROBLEM_CHARS && (
            <p className="hint">Type at least 3 characters. A short name like “two sum” is enough.</p>
          )}
          {composer.providerId === 'hosted' && signedIn && quota && (
            <p className="hint">
              {quota.plan === 'pro'
                ? `Pro: ${quota.remaining} of ${quota.limit} left this week, resets Mon`
                : `${quota.remaining} of ${quota.limit} free generations left`}
            </p>
          )}
          {composer.providerId === 'hosted' && !signedIn && <p className="hint">Sign in for 10 free generations. No key.</p>}
          <p className="hint">
            {composer.providerId === 'hosted'
              ? 'Free (hosted) needs a signed-in account. A verified trace is reused before any model is called.'
              : `${provider.corsNote} A saved key is required before generating.`}
          </p>
        </form>
        <aside className="preview-card">
          <p className="kicker">No key required</p>
          <h2>{preview.hook}</h2>
          <Stage frames={preview.trace.frames} player={player} mode="board" hook={preview.hook} approach={preview.approachLabel} />
          <p className="caption">{preview.trace.frames[player.index]?.caption}</p>
          <div className="demo-list">
            <button type="button" onClick={() => onOpenDemo('demo:shelf')}>
              Binary search
            </button>
            <button type="button" onClick={() => onOpenDemo('demo:prices')}>
              Two prices, brute vs hash
            </button>
            <button type="button" onClick={() => onOpenDemo('demo:maze')}>
              Maze BFS
            </button>
            <button type="button" onClick={() => onOpenDemo('demo:hops')}>
              Frog hops DP
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}
