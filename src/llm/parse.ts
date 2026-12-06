export interface SolutionDraft {
  summary: string;
  approachId: string;
  approachLabel: string;
  time: string;
  space: string;
  hook: string;
  code: string;
  visualizeInput: unknown;
  tests: { name: string; input: unknown; expected: unknown }[];
}

function asText(value: unknown, fallback: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : fallback;
  return (text || fallback).slice(0, max);
}

function slug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 40) || 'custom';
}

/** First balanced `{...}` object, ignoring markdown fences and trailing prose. */
export function extractJsonObject(raw: string): Record<string, unknown> | null {
  const text = raw.replace(/```(?:json)?/gi, '');
  let searchFrom = 0;
  let fallback: Record<string, unknown> | null = null;
  while (searchFrom < text.length) {
    const start = text.indexOf('{', searchFrom);
    if (start < 0) break;
    const slice = balancedObject(text, start);
    if (!slice) break;
    try {
      const data = JSON.parse(slice) as unknown;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const record = data as Record<string, unknown>;
        if (typeof record.code === 'string' || Array.isArray(record.tests)) return record;
        fallback ??= record;
      }
    } catch {
      /* Keep scanning. A later object may be the solution. */
    }
    searchFrom = start + 1;
  }
  return fallback;
}

function balancedObject(text: string, start: number): string | null {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

export function parseSolution(raw: string, requestedApproach: string): SolutionDraft {
  const data = extractJsonObject(raw);
  if (!data) throw new Error('The model did not return a JSON object.');
  const code = typeof data.code === 'string' ? data.code.trim() : '';
  if (!code.includes('function solve')) throw new Error('The code must define function solve(input, viz).');
  if (!Array.isArray(data.tests) || data.tests.length < 3 || data.tests.length > 6) {
    throw new Error('Provide 3 to 5 test cases.');
  }
  const tests = data.tests.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Test ${index + 1} is not an object.`);
    const test = item as Record<string, unknown>;
    if (!('input' in test) || !('expected' in test)) throw new Error(`Test ${index + 1} needs input and expected.`);
    return {
      name: asText(test.name, `case ${index + 1}`, 80),
      input: test.input,
      expected: test.expected,
    };
  });
  const approachId = slug(asText(data.approachId, requestedApproach, 40));
  return {
    summary: asText(data.summary, 'Generated solution.', 280),
    approachId: approachId === 'custom' ? slug(requestedApproach) : approachId,
    approachLabel: asText(data.approachLabel, approachId, 40),
    time: asText(data.time, 'n/a', 40),
    space: asText(data.space, 'n/a', 40),
    hook: asText(data.hook, 'WATCH THE SOLUTION', 42).toUpperCase(),
    code,
    visualizeInput: data.visualizeInput === undefined ? tests[0].input : data.visualizeInput,
    tests,
  };
}
