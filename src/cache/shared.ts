import { authHeaders } from '../auth/token.js';
import type { CachedGeneration } from './types.js';
import type { SharedLibrary } from '../llm/generate.js';

export interface HostedQuota {
  plan: 'free' | 'pro';
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string | null;
}

export function browserSharedLibrary(): SharedLibrary {
  return {
    async lookup(ids, approachId) {
      for (const id of ids) {
        try {
          const response = await fetch(`/api/generations?problemId=${encodeURIComponent(id)}&approachId=${encodeURIComponent(approachId)}`);
          if (!response.ok) continue;
          const data = (await response.json()) as { generation?: CachedGeneration | null };
          if (data.generation?.trace?.frames?.length) return data.generation;
        } catch {
          return null;
        }
      }
      return null;
    },
    async store(entry) {
      await fetch('/api/generations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(entry),
      });
    },
  };
}

export async function fetchHostedQuota(): Promise<HostedQuota | null> {
  try {
    const response = await fetch('/api/quota', { headers: await authHeaders() });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<HostedQuota>;
    if (data.plan !== 'free' && data.plan !== 'pro') return null;
    if (typeof data.remaining !== 'number' || typeof data.limit !== 'number' || typeof data.used !== 'number') return null;
    return {
      plan: data.plan,
      used: data.used,
      limit: data.limit,
      remaining: data.remaining,
      resetsAt: typeof data.resetsAt === 'string' ? data.resetsAt : null,
    };
  } catch {
    return null;
  }
}

export async function fetchBillingEnabled(): Promise<boolean> {
  try {
    const response = await fetch('/api/billing/config');
    if (!response.ok) return false;
    const data = (await response.json()) as { enabled?: boolean };
    return data.enabled === true;
  } catch {
    return false;
  }
}

export async function startCheckout(): Promise<string> {
  const response = await fetch('/api/billing/checkout', { method: 'POST', headers: await authHeaders() });
  const data = (await response.json().catch(() => null)) as { url?: string; error?: string; comingSoon?: boolean } | null;
  if (data?.comingSoon) return '';
  if (!response.ok || !data?.url) throw new Error(data?.error || 'Checkout did not start.');
  return data.url;
}

export async function syncCheckout(sessionId: string): Promise<void> {
  const response = await fetch('/api/billing/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ sessionId }),
  });
  const data = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) throw new Error(data?.error || 'Could not confirm the subscription.');
}

export async function startBillingPortal(): Promise<string> {
  const response = await fetch('/api/billing/portal', { method: 'POST', headers: await authHeaders() });
  const data = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!response.ok || !data?.url) throw new Error(data?.error || 'Billing portal did not open.');
  return data.url;
}
