const STOP = new Set([
  'a', 'an', 'the', 'of', 'to', 'and', 'or', 'in', 'on', 'for', 'with', 'is', 'are', 'you', 'your',
  'from', 'by', 'at', 'it', 'its', 'that', 'this', 'as', 'be', 'if', 'return', 'into', 'than', 'then',
]);

export interface ProblemIdentity {
  /** Primary cache id: leetcode number, slug, or a hash of the normalized text. */
  id: string;
  title: string;
  source: 'leetcode' | 'text';
  normalized: string;
  /** Other ids that should hit the same cache entry (number and slug). */
  aliases: string[];
}

export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function normalizeProblem(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokensOf(text: string): string[] {
  return normalizeProblem(text)
    .split(' ')
    .filter((token) => token.length >= 3 && !STOP.has(token) && !/^\d+$/.test(token));
}

/** Jaccard similarity on content tokens. 1 means the same token set. */
export function tokenSimilarity(a: string, b: string): number {
  const left = new Set(tokensOf(a));
  const right = new Set(tokensOf(b));
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  const union = left.size + right.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export const FUZZY_THRESHOLD = 0.62;

function firstLine(text: string): string {
  const line = text.split(/\r?\n/).map((part) => part.trim()).find(Boolean) ?? 'Untitled problem';
  return line.slice(0, 80);
}

export function identifyProblem(text: string): ProblemIdentity {
  const trimmed = text.trim();
  const slugUrl = trimmed.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i);
  const slugWord = trimmed.match(/\b(?:leetcode|lc)\s+(?:problem\s+)?([a-z][a-z0-9-]{2,})\b/i);
  const number = trimmed.match(/\b(?:leetcode|lc)\s*#?\s*(\d{1,4})\b/i) ?? trimmed.match(/^\s*(\d{1,4})\s*[.)]\s+\S+/);
  const slug = (slugUrl?.[1] ?? slugWord?.[1] ?? '').toLowerCase();
  const aliases: string[] = [];
  let id = '';
  let source: ProblemIdentity['source'] = 'text';
  if (number?.[1]) {
    id = `lc:${number[1]}`;
    source = 'leetcode';
    if (slug) aliases.push(`lc:${slug}`);
  } else if (slug) {
    id = `lc:${slug}`;
    source = 'leetcode';
  }
  const normalized = normalizeProblem(trimmed);
  const hashId = `text:${fnv1a(normalized)}`;
  if (!id) id = hashId;
  else aliases.push(hashId);
  const title = source === 'leetcode' && number?.[1] ? `LeetCode ${number[1]}` : firstLine(trimmed);
  return { id, title: title || firstLine(trimmed), source, normalized, aliases };
}

export function identityKeys(identity: ProblemIdentity): string[] {
  return [identity.id, ...identity.aliases.filter((alias) => alias !== identity.id)];
}
