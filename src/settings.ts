export type ProviderId = 'hosted' | 'openai' | 'anthropic' | 'gemini' | 'openrouter';

const PROVIDER_IDS: readonly ProviderId[] = ['hosted', 'openai', 'anthropic', 'gemini', 'openrouter'];

export function isProviderId(value: string): value is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

/** Hosted mode spends the site key. Every other provider needs a key saved in the browser. */
export function providerNeedsKey(id: ProviderId): boolean {
  return id !== 'hosted';
}

export function missingProviderKey(id: ProviderId, settings: Settings): boolean {
  if (!providerNeedsKey(id)) return false;
  return !(settings.keys[id]?.trim());
}

export interface Settings {
  keys: Partial<Record<ProviderId, string>>;
  /** Optional override when the official host blocks browser CORS. */
  baseUrls: Partial<Record<ProviderId, string>>;
  defaultProvider: ProviderId;
  defaultModel: string;
  endCard: string;
}

const KEY = 'clockstep.settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  keys: {},
  baseUrls: {},
  defaultProvider: 'hosted',
  defaultModel: 'deepseek/deepseek-v4-flash',
  endCard: 'CLOCKSTEP',
};

export function loadSettings(): Settings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS, keys: {}, baseUrls: {} };
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null;
    if (!parsed) return { ...DEFAULT_SETTINGS, keys: {}, baseUrls: {} };
    return {
      keys: parsed.keys ?? {},
      baseUrls: parsed.baseUrls ?? {},
      defaultProvider:
        parsed.defaultProvider && isProviderId(parsed.defaultProvider) ? parsed.defaultProvider : DEFAULT_SETTINGS.defaultProvider,
      defaultModel: parsed.defaultModel ?? '',
      endCard: parsed.endCard?.trim() || DEFAULT_SETTINGS.endCard,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, keys: {}, baseUrls: {} };
  }
}

export function saveSettings(settings: Settings) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(KEY, JSON.stringify(settings));
}
