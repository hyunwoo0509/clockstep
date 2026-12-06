import { approachBrief, approachById } from '../approaches.js';
import { identityKeys, identifyProblem } from '../core/canonical.js';
import { MIN_FRAMES } from '../core/types.js';
import { approachMatches, bestOf, fuzzyCandidates, matchesProblem, scoreOf, type FuzzyHit } from '../cache/policy.js';
import type { CachedGeneration, GenerationCache } from '../cache/types.js';
import { formatFailure, type ExecuteResult } from '../sandbox/execute.js';
import { runSandboxed } from '../sandbox/client.js';
import { recordAttempt } from '../scorecard.js';
import { HostedCacheHit, PaywallError, SignInRequiredError } from './hosted.js';
import { repairPrompt, retryPrompt, systemPrompt, userPrompt } from './prompt.js';
import { parseSolution, type SolutionDraft } from './parse.js';
import { assertModel, type LlmProvider } from './providers.js';
import { providerNeedsKey, type ProviderId } from '../settings.js';

export interface ModelChoice {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  baseUrl?: string;
  skipCache?: boolean;
}

export interface SharedLibrary {
  lookup(ids: string[], approachId: string): Promise<CachedGeneration | null>;
  store(entry: CachedGeneration): Promise<void>;
}

export interface ResolveArgs {
  problemText: string;
  approachIds: string[];
  models: ModelChoice[];
  cache: GenerationCache;
  shared?: SharedLibrary;
  approachNotes?: Record<string, string>;
  approachLabels?: Record<string, string>;
  force?: boolean;
  onStatus?: (message: string) => void;
  confirmFuzzy?: (hit: FuzzyHit) => Promise<'use' | 'fresh'>;
}

export interface GenerationFailure {
  label: string;
  message: string;
  paywall?: boolean;
  signIn?: boolean;
}

export interface ResolveResult {
  generations: CachedGeneration[];
  failures: GenerationFailure[];
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function successful(run: ExecuteResult): boolean {
  return Boolean(
    !run.compileError && run.trace && run.trace.frames.length >= MIN_FRAMES && run.results.length > 0 && run.results.every((item) => item.passed),
  );
}

function failureMessage(run: ExecuteResult): string {
  const parts = [run.compileError ?? '', formatFailure(run)];
  if (run.trace && run.trace.frames.length < MIN_FRAMES) {
    parts.push(`Only ${run.trace.frames.length} frames. Call viz.caption at least ${MIN_FRAMES} times.`);
  }
  if (!run.trace && !run.compileError) parts.push('The solution did not produce a trace.');
  return parts.filter(Boolean).join('\n');
}

async function completeDraft(
  choice: ModelChoice,
  system: string,
  user: string,
  approachId: string,
  problemId: string,
  usageId: string,
): Promise<SolutionDraft> {
  const request = {
    apiKey: choice.apiKey,
    model: assertModel(choice.model),
    system,
    baseUrl: choice.baseUrl,
    problemId,
    approachId,
    skipCache: choice.skipCache,
    usageId,
  };
  const raw = await choice.provider.complete({ ...request, user });
  try {
    return parseSolution(raw, approachId);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const repaired = await choice.provider.complete({ ...request, user: repairPrompt(raw, reason), skipCache: true });
    return parseSolution(repaired, approachId);
  }
}

export async function generateWithModel(
  problemText: string,
  approachId: string,
  choice: ModelChoice,
  identityIds: { id: string; title: string; aliases: string[] },
  note?: string,
): Promise<CachedGeneration> {
  const started = Date.now();
  const usageId = makeId();
  const system = systemPrompt();
  let retries = 0;
  let draft: SolutionDraft | null = null;
  let run: ExecuteResult | null = null;
  let error = '';
  try {
    draft = await completeDraft(choice, system, userPrompt(problemText, approachId, note), approachId, identityIds.id, usageId);
    run = await runSandboxed(draft.code, draft.tests, { visualizeInput: draft.visualizeInput });
    if (!successful(run)) {
      retries = 1;
      error = failureMessage(run);
      draft = await completeDraft(
        choice,
        system,
        retryPrompt(problemText, approachId, draft.code, error, note),
        approachId,
        identityIds.id,
        usageId,
      );
      run = await runSandboxed(draft.code, draft.tests, { visualizeInput: draft.visualizeInput });
    }
  } catch (caught) {
    if (caught instanceof HostedCacheHit && caught.generation.trace?.frames?.length) return caught.generation;
    if (caught instanceof PaywallError || caught instanceof SignInRequiredError) throw caught;
    const message = caught instanceof Error ? caught.message : String(caught);
    recordAttempt({
      provider: choice.provider.id,
      model: choice.model.trim(),
      passed: false,
      firstTry: false,
      retries,
      latencyMs: Date.now() - started,
      steps: 0,
      at: Date.now(),
    });
    throw new Error(message);
  }

  const passed = run !== null && successful(run);
  const steps = run?.trace?.frames.length ?? 0;
  recordAttempt({
    provider: choice.provider.id,
    model: choice.model.trim(),
    passed,
    firstTry: passed && retries === 0,
    retries,
    latencyMs: Date.now() - started,
    steps,
    at: Date.now(),
  });
  if (!passed || !draft || !run?.trace) {
    throw new Error(run ? failureMessage(run) : error || 'Generation failed.');
  }

  const label = approachById(draft.approachId)?.label ?? draft.approachLabel;
  return {
    id: makeId(),
    problemId: identityIds.id,
    aliases: identityIds.aliases,
    problemTitle: identityIds.title,
    problemText,
    approachId: draft.approachId,
    approachLabel: label,
    summary: draft.summary,
    time: draft.time,
    space: draft.space,
    hook: draft.hook,
    code: draft.code,
    visualizeInput: draft.visualizeInput,
    tests: run.results,
    trace: run.trace,
    provider: choice.provider.id,
    model: choice.model.trim(),
    steps,
    firstTry: retries === 0,
    retries,
    latencyMs: Date.now() - started,
    createdAt: Date.now(),
    score: scoreOf(steps, run.results),
  };
}

export async function resolveRequest(args: ResolveArgs): Promise<ResolveResult> {
  const identity = identifyProblem(args.problemText);
  const entries = await args.cache.list();
  let ids = identityKeys(identity);
  if (!args.force) {
    const hasExact = entries.some((entry) => matchesProblem(entry, ids));
    if (!hasExact && args.confirmFuzzy) {
      const [hit] = fuzzyCandidates(entries, args.problemText, ids);
      if (hit) {
        const choice = await args.confirmFuzzy(hit);
        if (choice === 'use') ids = [hit.entry.problemId, ...hit.entry.aliases];
      }
    }
  }

  const generations: CachedGeneration[] = [];
  const failures: GenerationFailure[] = [];
  const jobs = args.approachIds.flatMap((approachId) => args.models.map((model) => ({ approachId, model })));

  for (let index = 0; index < jobs.length; index++) {
    const job = jobs[index];
    const approachLabel = args.approachLabels?.[job.approachId] ?? approachById(job.approachId)?.label ?? job.approachId;
    args.onStatus?.(`${approachLabel} · ${job.model.model} (${index + 1}/${jobs.length})`);
    if (!args.force) {
      const pooled = entries
        .concat(generations)
        .filter((entry) => matchesProblem(entry, ids) && approachMatches(entry, job.approachId));
      const sameModel = pooled.filter(
        (entry) => entry.provider === job.model.provider.id && entry.model === job.model.model.trim(),
      );
      const cached = args.models.length > 1 ? bestOf(sameModel) : bestOf(pooled);
      if (cached && !generations.some((item) => item.id === cached.id)) {
        generations.push(cached);
        if (args.shared && !cached.problemId.startsWith('demo:')) void args.shared.store(cached).catch(() => undefined);
        continue;
      }
      if (cached && generations.some((item) => item.id === cached.id)) continue;
      if (args.shared) {
        try {
          const remote = await args.shared.lookup(ids, job.approachId);
          if (remote?.trace?.frames?.length && approachMatches(remote, job.approachId) && !generations.some((item) => item.id === remote.id)) {
            await args.cache.put(remote);
            generations.push(remote);
            entries.push(remote);
            continue;
          }
        } catch {
          /* A shared-cache miss still generates. */
        }
      }
    }
    if (providerNeedsKey(job.model.provider.id as ProviderId) && !job.model.apiKey.trim()) {
      failures.push({
        label: `${approachLabel} · ${job.model.model || job.model.provider.label}`,
        message: `Add a ${job.model.provider.label} API key in Settings before generating.`,
      });
      continue;
    }
    try {
      const created = await generateWithModel(
        args.problemText,
        job.approachId,
        job.model,
        {
          id: ids[0] ?? identity.id,
          title: identity.title,
          aliases: ids.filter((id) => id !== ids[0]),
        },
        args.approachNotes?.[job.approachId],
      );
      await args.cache.put(created);
      if (args.shared) {
        try {
          await args.shared.store(created);
        } catch {
          /* The local copy is already saved. */
        }
      }
      generations.push(created);
      entries.push(created);
    } catch (error) {
      failures.push({
        label: `${approachLabel} · ${job.model.model}`,
        message: error instanceof Error ? error.message : String(error),
        paywall: error instanceof PaywallError,
        signIn: error instanceof SignInRequiredError,
      });
    }
  }

  if (generations.length === 0 && failures.length === 0) {
    failures.push({ label: 'Generate', message: approachBrief(args.approachIds[0] ?? 'auto') });
  }
  return { generations, failures };
}
