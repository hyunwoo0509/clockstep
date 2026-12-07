import { createClerkClient } from '@clerk/backend';
import type { ApiCall } from './http.js';

export const SIGN_IN_MESSAGE = 'Sign in to use free hosted generation.';

export type SessionVerifier = (token: string) => Promise<string | null>;

function clerkPublishableKey(): string {
  return (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY || '').trim();
}

function authorizedParties(): string[] {
  const parties = ['https://clockstep.vercel.app', 'http://localhost:5173', 'http://127.0.0.1:5173'];
  const app = (process.env.APP_URL ?? '').trim().replace(/\/$/, '');
  if (app && !parties.includes(app)) parties.push(app);
  return parties;
}

async function clerkVerifier(token: string): Promise<string | null> {
  const secretKey = process.env.CLERK_SECRET_KEY?.trim();
  if (!secretKey) return null;
  const publishableKey = clerkPublishableKey();
  try {
    const clerk = createClerkClient({ secretKey, ...(publishableKey ? { publishableKey } : {}) });
    const request = new Request('https://clockstep.vercel.app/api/generate', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const state = await clerk.authenticateRequest(request, {
      acceptsToken: 'session_token',
      authorizedParties: authorizedParties(),
    });
    if (!state.isAuthenticated) return null;
    return state.toAuth()?.userId ?? null;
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
