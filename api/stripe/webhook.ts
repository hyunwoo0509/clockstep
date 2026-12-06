import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleStripeWebhook } from '../../server/billing.js';
import { ipFromHeaders } from '../../server/ip.js';
import type { ApiCall } from '../../server/http.js';

export const config = { api: { bodyParser: false } };

function header(req: IncomingMessage, name: string): string | null {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

async function rawBody(req: IncomingMessage): Promise<string> {
  const body = (req as IncomingMessage & { body?: unknown }).body;
  if (typeof body === 'string') return body;
  if (Buffer.isBuffer(body)) return body.toString('utf8');
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const host = header(req, 'host') ?? 'localhost';
  const raw = await rawBody(req);
  const call: ApiCall = {
    method: req.method ?? 'POST',
    url: new URL(req.url ?? '/api/stripe/webhook', `https://${host}`),
    ip: ipFromHeaders({ get: (name) => header(req, name) }, req.socket?.remoteAddress || 'unknown'),
    authorization: header(req, 'authorization'),
    stripeSignature: header(req, 'stripe-signature'),
    rawBody: raw,
    json: async () => (raw ? JSON.parse(raw) : {}),
  };
  const result = await handleStripeWebhook(call);
  res.statusCode = result.status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(result.body));
}
