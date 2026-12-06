export interface ApiCall {
  method: string;
  url: URL;
  json: () => Promise<unknown>;
  ip: string;
  authorization?: string | null;
  rawBody?: string;
  stripeSignature?: string | null;
}

export interface ApiResult {
  status: number;
  body: unknown;
}

export function jsonResult(status: number, body: unknown): ApiResult {
  return { status, body };
}

const MAX_PROMPT_CHARS = 24_000;

export function promptField(value: unknown, label: string): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof value !== 'string' || !value.trim()) return { ok: false, error: `${label} is required.` };
  if (value.length > MAX_PROMPT_CHARS) return { ok: false, error: `${label} is too long.` };
  return { ok: true, text: value };
}
