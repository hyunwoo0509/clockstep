import { ipFromHeaders } from './ip.js';
import type { ApiCall, ApiResult } from './http.js';

export interface NodeApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface NodeApiResponse {
  status(code: number): NodeApiResponse;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
}

function headerGet(headers: NodeApiRequest['headers'], name: string): string | null {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function runOnVercel(
  req: NodeApiRequest,
  res: NodeApiResponse,
  handle: (call: ApiCall) => Promise<ApiResult>,
): Promise<void> {
  const host = headerGet(req.headers, 'host') ?? 'localhost';
  const url = new URL(req.url ?? '/', `https://${host}`);
  const result = await handle({
    method: req.method ?? 'GET',
    url,
    ip: ipFromHeaders({ get: (name) => headerGet(req.headers, name) }, req.socket?.remoteAddress || 'unknown'),
    authorization: headerGet(req.headers, 'authorization'),
    stripeSignature: headerGet(req.headers, 'stripe-signature'),
    rawBody: typeof req.body === 'string' ? req.body : undefined,
    json: async () => {
      if (typeof req.body === 'string') return JSON.parse(req.body);
      return req.body ?? {};
    },
  });
  res.status(result.status).json(result.body);
}
