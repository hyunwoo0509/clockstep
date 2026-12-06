import type { IncomingMessage, ServerResponse } from 'node:http';
import { dispatch } from './handlers.js';
import { ipFromHeaders } from './ip.js';
import type { ApiCall } from './http.js';

const MAX_BODY = 300_000;

function readRaw(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer | string) => {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      size += buffer.length;
      if (size > MAX_BODY) {
        reject(new Error('too-large'));
        req.destroy();
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function headerGet(req: IncomingMessage, name: string): string | null {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function handleNode(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const send = (status: number, body: unknown) => {
    if (res.writableEnded) return;
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  };
  let raw = '';
  try {
    raw = await readRaw(req);
  } catch {
    send(413, { error: 'Request body is too large.' });
    return;
  }
  const call: ApiCall = {
    method: req.method ?? 'GET',
    url,
    ip: ipFromHeaders(
      { get: (name) => headerGet(req, name) },
      req.socket?.remoteAddress || 'unknown',
    ),
    authorization: headerGet(req, 'authorization'),
    stripeSignature: headerGet(req, 'stripe-signature'),
    rawBody: raw,
    json: async () => (raw ? JSON.parse(raw) : {}),
  };
  try {
    const result = await dispatch(url.pathname, call);
    if (!result) {
      send(404, { error: 'No API route.' });
      return;
    }
    send(result.status, result.body);
  } catch {
    send(400, { error: 'Body must be JSON.' });
  }
}
