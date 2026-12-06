import { useEffect, useRef, useState } from 'react';
import { expandApproaches, pickerOptions, type ApproachOption } from './approaches.js';
import { openAppCache } from './cache/browser.js';
import { browserSharedLibrary, fetchBillingEnabled, fetchHostedQuota, startBillingPortal, startCheckout, syncCheckout, type HostedQuota } from './cache/shared.js';
import type { CachedGeneration, GenerationCache } from './cache/types.js';
import { demoEntries } from './demos/catalog.js';
import { AuthBar } from './auth/AuthBar.js';
import { useAuthState } from './auth/state.js';
import { resolveRequest } from './llm/generate.js';
import { DEFAULT_HOSTED_MODEL, hostedModelError } from './llm/hosted.js';
import { getProvider } from './llm/providers.js';
import { requestApproaches } from './llm/suggest.js';
import { Chiptune } from './audio/live.js';
import type { Cue } from './core/types.js';
import { MIN_PROBLEM_CHARS } from './core/types.js';
import { AccountPage } from './pages/AccountPage.js';
import { HomePage, type Composer } from './pages/HomePage.js';
import { Paywall } from './pages/Paywall.js';
import { PricingPage } from './pages/PricingPage.js';
import { LibraryPage } from './pages/LibraryPage.js';
import { ScorecardPage } from './pages/ScorecardPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { WorkspacePage } from './pages/WorkspacePage.js';
import { pageName, useRoute } from './router.js';
import { loadSettings, missingProviderKey, type Settings } from './settings.js';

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
  const [approachOptions, setApproachOptions] = useState<ApproachOption[]>(() => pickerOptions(null));
  const [suggestionNote, setSuggestionNote] = useState('');
  const [quota, setQuota] = useState<HostedQuota | null>(null);
  const [formError, setFormError] = useState('');
  const [paywall, setPaywall] = useState(false);
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [accountNotice, setAccountNotice] = useState('');
  const auth = useAuthState();
  const audioRef = useRef<Chiptune | null>(null);
  const cacheRef = useRef<GenerationCache | null>(null);
  const suggestionsRef = useRef<ApproachOption[]>([]);
  const suggestionTask = useRef<Promise<void> | null>(null);
  const sharedRef = useRef(browserSharedLibrary());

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

  useEffect(() => {
    let cancel = false;
    fetchBillingEnabled().then((enabled) => {
      if (!cancel) setBillingEnabled(enabled);
    });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (page !== 'account' || !auth.signedIn) return;
    const sessionId = new URLSearchParams(window.location.search).get('session_id');
    if (!sessionId) return;
    let cancel = false;
    void syncCheckout(sessionId)
      .then(() => fetchHostedQuota())
      .then((next) => {
        if (cancel) return;
        if (next) setQuota(next);
        setAccountNotice(next?.plan === 'pro' ? 'Pro is active.' : 'Payment received. Pro appears as soon as Stripe confirms it.');
      })
      .catch((error: unknown) => {
        if (!cancel) setAccountNotice(error instanceof Error ? error.message : 'Could not confirm the subscription.');
      });
    return () => {
      cancel = true;
    };
  }, [page, auth.signedIn]);

  useEffect(() => {
    if (!auth.signedIn) {
      setQuota(null);
      return;
    }
    let cancel = false;
    fetchHostedQuota().then((next) => {
      if (!cancel) setQuota(next);
    });
    return () => {
      cancel = true;
    };
  }, [auth.signedIn, session?.running, page]);

  useEffect(() => {
    const text = composer.problemText.trim();
    if (text.length < MIN_PROBLEM_CHARS) {
      suggestionsRef.current = [];
      setApproachOptions(pickerOptions(null));
      setSuggestionNote('');
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const task = requestApproaches({
        problemText: text,
        providerId: composer.providerId,
        model: composer.model,
        apiKey: settings.keys[composer.providerId] ?? '',
        baseUrl: settings.baseUrls[composer.providerId],
        signal: controller.signal,
      }).then((result) => {
        if (controller.signal.aborted) return;
        suggestionsRef.current = result.fallback ? [] : result.approaches;
        const options = pickerOptions(result.fallback ? null : result.approaches);
        setApproachOptions(options);
        setSuggestionNote(result.message);
        const allowed = new Set(options.map((item) => item.id));
        setComposer((current) => {
          if (current.problemText.trim() !== text) return current;
          const kept = current.approachIds.filter((id) => allowed.has(id));
          if (kept.length === current.approachIds.length) return current;
          return { ...current, approachIds: kept.length ? kept : ['auto'] };
        });
      });
      suggestionTask.current = task;
      void task.finally(() => {
        if (suggestionTask.current === task) suggestionTask.current = null;
      });
    }, 700);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [composer.problemText, composer.providerId, composer.model, settings]);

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
    if (suggestionTask.current) {
      await Promise.race([suggestionTask.current, new Promise((resolve) => setTimeout(resolve, 8000))]);
    }
    const primary = getProvider(composer.providerId);
    const modelId = (id: typeof primary.id, model: string) => (id === 'hosted' ? model.trim() || DEFAULT_HOSTED_MODEL : model);
    const models = [
      {
        provider: primary,
        model: modelId(primary.id, composer.model),
        apiKey: settings.keys[primary.id] ?? '',
        baseUrl: settings.baseUrls[primary.id],
        skipCache: force,
      },
    ];
    if (composer.compareOn && composer.compareModel.trim()) {
      const extra = getProvider(composer.compareProviderId);
      models.push({
        provider: extra,
        model: modelId(extra.id, composer.compareModel),
        apiKey: settings.keys[extra.id] ?? '',
        baseUrl: settings.baseUrls[extra.id],
        skipCache: force,
      });
    }
    const suggested = suggestionsRef.current;
    const result = await resolveRequest({
      problemText: composer.problemText,
      approachIds: expandApproaches(
        composer.approachIds,
        suggested.map((item) => item.id),
      ),
      approachNotes: Object.fromEntries(suggested.map((item) => [item.id, item.blurb])),
      approachLabels: Object.fromEntries(suggested.map((item) => [item.id, item.label])),
      models,
      cache: library,
      shared: sharedRef.current,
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
    if (result.failures.some((failure) => failure.paywall)) setPaywall(true);
    if (result.failures.some((failure) => failure.signIn)) auth.openSignIn();
    remember(result.generations);
  };

  const upgrade = () => {
    if (!billingEnabled) return;
    void startCheckout()
      .then((url) => {
        if (url) window.location.href = url;
      })
      .catch((error: unknown) => {
        setFormError(error instanceof Error ? error.message : 'Checkout did not start.');
        setPaywall(false);
      });
  };

  const manageBilling = () => {
    void startBillingPortal()
      .then((url) => {
        window.location.href = url;
      })
      .catch((error: unknown) => setAccountNotice(error instanceof Error ? error.message : 'Billing portal did not open.'));
  };

  const begin = (force: boolean) => {
    setFormError('');
    const usesHosted = composer.providerId === 'hosted' || (composer.compareOn && composer.compareProviderId === 'hosted');
    if (usesHosted && !auth.enabled) {
      setFormError('Sign-in is not configured for hosted generation.');
      return;
    }
    if (usesHosted && !auth.signedIn) {
      auth.openSignIn();
      return;
    }
    if (missingProviderKey(composer.providerId, settings)) {
      go('/settings?need=key');
      return;
    }
    if (composer.compareOn && composer.compareModel.trim() && missingProviderKey(composer.compareProviderId, settings)) {
      go('/settings?need=key');
      return;
    }
    const hostedError =
      (composer.providerId === 'hosted' ? hostedModelError(composer.model) : null) ||
      (composer.compareOn && composer.compareProviderId === 'hosted' ? hostedModelError(composer.compareModel) : null);
    if (hostedError) {
      setFormError(hostedError);
      return;
    }
    void run(force);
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
          <a href="/pricing" onClick={(event) => { event.preventDefault(); go('/pricing'); }}>
            Pricing
          </a>
          <a href="/account" onClick={(event) => { event.preventDefault(); go('/account'); }}>
            Account
          </a>
          <a href="/settings" onClick={(event) => { event.preventDefault(); go('/settings'); }}>
            Settings
          </a>
          <span className="account-slot">
            <AuthBar />
          </span>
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
          onGenerate={() => begin(false)}
          busy={session?.running ?? false}
          approachOptions={approachOptions}
          suggestionNote={suggestionNote}
          quota={quota}
          signedIn={auth.signedIn}
          formError={formError}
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
          onRegenerate={() => begin(true)}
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
      {page === 'pricing' && <PricingPage billingEnabled={billingEnabled} onUpgrade={upgrade} onHome={() => go('/')} />}
      {page === 'account' && (
        <AccountPage
          signedIn={auth.signedIn}
          usage={quota}
          billingEnabled={billingEnabled}
          notice={accountNotice || (window.location.search.includes('checkout=success') ? 'Payment received. Pro appears after Stripe confirms it.' : '')}
          onSignIn={auth.openSignIn}
          onUpgrade={upgrade}
          onManage={manageBilling}
        />
      )}
      <footer className="foot">Hosted reels need a signed-in account. Your own key stays in this browser. Traces stay in IndexedDB.</footer>
      {paywall && <Paywall billingEnabled={billingEnabled} onUpgrade={upgrade} onClose={() => setPaywall(false)} />}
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
