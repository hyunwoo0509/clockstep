const KEY = 'clockstep.scorecard.v1';
const MAX_ATTEMPTS = 200;
let memory: AttemptRecord[] = [];

export interface AttemptRecord {
  provider: string;
  model: string;
  passed: boolean;
  firstTry: boolean;
  retries: number;
  latencyMs: number;
  steps: number;
  at: number;
}

export interface ModelScore {
  provider: string;
  model: string;
  attempts: number;
  passes: number;
  firstTryPasses: number;
  retries: number;
  avgLatencyMs: number;
  avgSteps: number;
}

export function summarize(records: AttemptRecord[]): ModelScore[] {
  const groups = new Map<string, AttemptRecord[]>();
  for (const record of records) {
    const key = `${record.provider}\n${record.model}`;
    const list = groups.get(key) ?? [];
    list.push(record);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([, list]) => {
      const passes = list.filter((item) => item.passed);
      const latency = list.reduce((sum, item) => sum + item.latencyMs, 0);
      const steps = passes.reduce((sum, item) => sum + item.steps, 0);
      return {
        provider: list[0].provider,
        model: list[0].model,
        attempts: list.length,
        passes: passes.length,
        firstTryPasses: list.filter((item) => item.passed && item.firstTry).length,
        retries: list.reduce((sum, item) => sum + item.retries, 0),
        avgLatencyMs: list.length ? Math.round(latency / list.length) : 0,
        avgSteps: passes.length ? Math.round(steps / passes.length) : 0,
      };
    })
    .sort((a, b) => b.passes - a.passes || a.avgLatencyMs - b.avgLatencyMs || a.model.localeCompare(b.model));
}

export function loadAttempts(): AttemptRecord[] {
  if (typeof localStorage === 'undefined') return memory;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]') as AttemptRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordAttempt(record: AttemptRecord): AttemptRecord[] {
  const next = [...loadAttempts(), record].slice(-MAX_ATTEMPTS);
  if (typeof localStorage === 'undefined') memory = next;
  else localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function clearAttempts() {
  memory = [];
  if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
}
