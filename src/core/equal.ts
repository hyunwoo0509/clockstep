export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) out[key] = sortKeys(source[key]);
    return out;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

export function sameValue(actual: unknown, expected: unknown): boolean {
  return canonicalJson(actual) === canonicalJson(expected);
}

export function cloneJson(value: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof value === 'undefined') {
    return { ok: false, error: 'solve returned undefined. Return the answer explicitly.' };
  }
  try {
    return { ok: true, value: JSON.parse(JSON.stringify(value)) as unknown };
  } catch {
    return { ok: false, error: 'Return value must be JSON data (no functions, maps, or cycles).' };
  }
}
