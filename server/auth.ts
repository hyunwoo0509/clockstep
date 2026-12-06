import { verifyToken } from '@clerk/backend';
import type { ApiCall } from './http.js';

export const SIGN_IN_MESSAGE = 'Sign in to use free hosted generation.';

export type SessionVerifier = (token: string) => Promise<string | null>;

async function clerkVerifier(token: string): Promise<string | null> {
  const secret = process.env.CLERK_SECRET_KEY?.trim();
  if (!secret) return null;
  try {
    const payload = await verifyToken(token, { secretKey: secret });
    return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

let verifier: SessionVerifier = clerkVerifier;

export function setSessionVerifierForTests(next: SessionVerifier | null) {
  verifier = next ?? clerkVerifier;
}

export async function requireUser(
  call: ApiCall,
): Promise<{ ok: true; userId: string } | { ok: false; status: 401 | 503; error: string }> {
  const header = call.authorization ?? '';
  const token = /^bearer\s+/i.test(header) ? header.replace(/^bearer\s+/i, '').trim() : '';
  if (!token) return { ok: false, status: 401, error: SIGN_IN_MESSAGE };
  const userId = await verifier(token);
  if (userId) return { ok: true, userId };
  if (!process.env.CLERK_SECRET_KEY?.trim() && verifier === clerkVerifier) {
    return { ok: false, status: 503, error: 'Sign-in is not configured.' };
  }
  return { ok: false, status: 401, error: SIGN_IN_MESSAGE };
}
