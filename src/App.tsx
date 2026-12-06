import { useEffect, useRef, useState } from 'react';
import { expandApproaches } from './approaches';
import { openAppCache } from './cache/browser';
import type { CachedGeneration, GenerationCache } from './cache/types';
import { demoEntries } from './demos/catalog';
import { resolveRequest } from './llm/generate';
import { getProvider } from './llm/providers';
import { Chiptune } from './audio/live';
import type { Cue } from './core/types';
import { HomePage, type Composer } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { ScorecardPage } from './pages/ScorecardPage';
import { SettingsPage } from './pages/SettingsPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { pageName, useRoute } from './router';
import { loadSettings, type Settings } from './settings';

interface Session {
  problemText: string;
  generations: CachedGeneration[];
  failures: { label: string; message: string }[];
  status: string;
  running: boolean;
  freshIds: string[];
}

interface FuzzyPrompt {
  title: string;
  score: number;
  resolve: (choice: 'use' | 'fresh') => void;
}

function initialComposer(settings: Settings): Composer {
  return {
    problemText: '',
    approachIds: ['several'],
    providerId: settings.defaultProvider,
    model: settings.defaultModel,
    compareOn: false,
    compareProviderId: settings.defaultProvider === 'openrouter' ? 'gemini' : 'openrouter',
    compareModel: '',
  };
}

export function App() {
  const { path, go } = useRoute();
  const page = pageName(path);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [composer, setComposer] = useState<Composer>(() => initialComposer(loadSettings()));
  const [cache, setCache] = useState<GenerationCache | null>(null);
  const [bootError, setBootError] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [fuzzy, setFuzzy] = useState<FuzzyPrompt | null>(null);
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<Chiptune | null>(null);
  const cacheRef = useRef<GenerationCache | null>(null);

  useEffect(() => {
    let cancel = false;
    openAppCache()
      .then((opened) => {
        if (cancel) return;
        cacheRef.current = opened;
        setCache(opened);
      })
      .catch((error: unknown) => {
        if (!cancel) setBootError(error instanceof Error ? error.message : 'Could not open the library.');
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (page !== 'workspace' || session || !cache) return;
    const raw = sessionStorage.getItem('clockstep.active');
    if (!raw) return;
    const ids = JSON.parse(raw) as string[];
    cache.list().then((entries) => {
      const generations = ids
        .map((id) => entries.find((entry) => entry.id === id))
        .filter((entry): entry is CachedGeneration => Boolean(entry));
      if (!generations.length) return;
      setSession({
        problemText: generations[0].problemText,
        generations,
        failures: [],
        status: 'Ready',
        running: false,
        freshIds: [],
      });
    });
  }, [page, session, cache]);

  const playCue = (cue: Cue | null) => {
    if (muted || !cue) return;
    audioRef.current ??= new Chiptune();
    audioRef.current.setMuted(false);
    audioRef.current.resume();
    audioRef.current.play(cue);
  };

  const remember = (generations: CachedGeneration[]) => {
    sessionStorage.setItem('clockstep.active', JSON.stringify(generations.map((entry) => entry.id)));
  };

  const openGenerations = (generations: CachedGeneration[]) => {
    if (!generations.length) return;
    setSession({
      problemText: generations[0].problemText,
      generations,
      failures: [],
      status: 'Ready',
      running: false,
      freshIds: [],
    });
    setComposer((current) => ({ ...current, problemText: generations[0].problemText }));
    remember(generations);
    go('/workspace');
  };

  const run = async (force: boolean) => {
    const library = cacheRef.current;
    if (!library) {
      setBootError('The library is still opening.');
      return;
    }
    const started = Date.now();
    const nextSession: Session = {
      problemText: composer.problemText,
      generations: force ? [] : (session?.generations ?? []),
      failures: [],
      status: 'Checking the library',
      running: true,
      freshIds: [],
    };
    setSession(nextSession);
    go('/workspace');
    const primary = getProvider(composer.providerId);
    const models = [
      {
        provider: primary,
        model: composer.model,
        apiKey: settings.keys[primary.id] ?? '',
        baseUrl: settings.baseUrls[primary.id],
      },
    ];
    if (composer.compareOn && composer.compareModel.trim()) {
      const extra = getProvider(composer.compareProviderId);
      models.push({
        provider: extra,
        model: composer.compareModel,
        apiKey: settings.keys[extra.id] ?? '',
        baseUrl: settings.baseUrls[extra.id],
      });
    }
    const result = await resolveRequest({
      problemText: composer.problemText,
      approachIds: expandApproaches(composer.approachIds),
      models,
      cache: library,
      force,
      onStatus: (status) => setSession((current) => (current ? { ...current, status } : current)),
      confirmFuzzy: (hit) =>
        new Promise((resolve) => {
          setFuzzy({
            title: hit.entry.problemTitle,
            score: hit.score,
            resolve,
          });
        }),
    });
    setSession({
      problemText: composer.problemText,
      generations: result.generations,
      failures: result.failures,
      status: result.generations.length ? 'Ready' : 'Needs another try',
      running: false,
      freshIds: result.generations.filter((entry) => entry.createdAt >= started).map((entry) => entry.id),
    });
    remember(result.generations);
  };

  return (
    <div className="site">
      <header className="nav">
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            go('/');
          }}
        >
          Clockstep
        </a>
        <nav>
          <a href="/" onClick={(event) => { event.preventDefault(); go('/'); }}>
            Solve
          </a>
          <a href="/library" onClick={(event) => { event.preventDefault(); go('/library'); }}>
            Library
          </a>
          <a href="/scorecard" onClick={(event) => { event.preventDefault(); go('/scorecard'); }}>
            Scorecard
          </a>
          <a href="/settings" onClick={(event) => { event.preventDefault(); go('/settings'); }}>
            Settings
          </a>
          <button
            type="button"
            className="texty"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              audioRef.current?.setMuted(next);
            }}
          >
            {muted ? 'Sound off' : 'Sound on'}
          </button>
        </nav>
      </header>
      {bootError && <p className="banner">{bootError}</p>}
      {page === 'home' && (
        <HomePage
          composer={composer}
          onChange={setComposer}
          onGenerate={() => void run(false)}
          busy={session?.running ?? false}
          onOpenDemo={(problemId) => openGenerations(demoEntries().filter((entry) => entry.problemId === problemId))}
        />
      )}
      {page === 'workspace' && (
        <WorkspacePage
          problemText={session?.problemText ?? composer.problemText}
          generations={session?.generations ?? []}
          failures={session?.failures ?? []}
          status={session?.status ?? 'Ready'}
          running={session?.running ?? false}
          freshIds={session?.freshIds ?? []}
          endCard={settings.endCard}
          composer={composer}
          onChange={setComposer}
          onRegenerate={() => void run(true)}
          onCue={playCue}
          onSaveVideo={(id, blob) => void cacheRef.current?.saveVideo(id, blob)}
          onLoadVideo={(id) => cacheRef.current?.getVideo(id) ?? Promise.resolve(null)}
        />
      )}
      {page === 'library' && <LibraryPage cache={cache} onOpen={openGenerations} />}
      {page === 'settings' && (
        <SettingsPage
          onSaved={(next) => {
            setSettings(next);
            setComposer((current) => ({
              ...current,
              providerId: next.defaultProvider,
              model: next.defaultModel || current.model,
            }));
          }}
        />
      )}
      {page === 'scorecard' && <ScorecardPage />}
      <footer className="foot">Static site. Traces stay in IndexedDB on this browser. No account, no install.</footer>
      {fuzzy && (
        <div className="modal-back">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="fuzzy-title">
            <h2 id="fuzzy-title">This looks like a saved problem</h2>
            <p>
              {fuzzy.title} shares about {Math.round(fuzzy.score * 100)}% of the content words. Reuse the verified trace, or generate a new one?
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  fuzzy.resolve('use');
                  setFuzzy(null);
                }}
              >
                Use cached
              </button>
              <button
                type="button"
                onClick={() => {
                  fuzzy.resolve('fresh');
                  setFuzzy(null);
                }}
              >
                Generate new
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
