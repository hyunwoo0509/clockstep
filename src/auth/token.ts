let getter: (() => Promise<string | null>) | null = null;

export function setAuthTokenGetter(next: (() => Promise<string | null>) | null) {
  getter = next;
}

export async function authHeaders(): Promise<Record<string, string>> {
  if (!getter) return {};
  try {
    const token = await getter();
    return token ? { authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
