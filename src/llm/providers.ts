import type { CachedGeneration } from '../cache/types.js';
import { authHeaders } from '../auth/token.js';
import { DEFAULT_HOSTED_MODEL, HostedCacheHit, PaywallError, SignInRequiredError, VISITOR_LIMIT_MESSAGE } from './hosted.js';
import type { ProviderId } from '../settings.js';

export interface LlmRequest {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  baseUrl?: string;
  problemId?: string;
  approachId?: string;
  skipCache?: boolean;
  usageId?: string;
}

export interface ModelSuggestion {
  id: string;
  note: string;
}

export interface LlmProvider {
  id: ProviderId;
  label: string;
  keyHint: string;
  /** Browser calls to this host may fail CORS. Set a base URL only if you control a proxy. */
  corsNote: string;
  defaultBaseUrl: string;
  suggestions: ModelSuggestion[];
  complete(request: LlmRequest): Promise<string>;
}

export function assertModel(model: string): string {
  const trimmed = model.trim();
  if (!trimmed) throw new Error('Enter a model id. The suggestions are optional.');
  if (trimmed.length > 120) throw new Error('Model id is too long.');
  return trimmed;
}

async function errorText(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof body.error === 'string') return body.error;
    if (body.error && typeof body.error.message === 'string') return body.error.message;
  } catch {
    /* The host returned plain text. */
  }
  return text.slice(0, 400) || `HTTP ${response.status}`;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(await errorText(response));
  return response.json() as Promise<unknown>;
}

function chatCompletions(defaultUrl: string, extraHeaders: Record<string, string>, jsonObject = false) {
  return async (request: LlmRequest): Promise<string> => {
    const model = assertModel(request.model);
    const url = request.baseUrl?.trim() || defaultUrl;
    const headers = {
      'content-type': 'application/json',
      authorization: `Bearer ${request.apiKey}`,
      ...extraHeaders,
    };
    const body = {
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
    };
    let data: { choices?: { message?: { content?: string } }[] };
    try {
      data = (await postJson(url, headers, jsonObject ? { ...body, response_format: { type: 'json_object' } } : body)) as typeof data;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!jsonObject || !/response_format|json_object/i.test(message)) throw error;
      data = (await postJson(url, headers, body)) as typeof data;
    }
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('The model returned an empty response.');
    return content;
  };
}

export const providers: LlmProvider[] = [
  {
    id: 'hosted',
    label: 'Free (hosted)',
    keyHint: '',
    corsNote: 'Sign in. 10 free generations, then Pro is $9.99 a month. Advanced providers below use your own key.',
    defaultBaseUrl: '/api/generate',
    suggestions: [
      { id: DEFAULT_HOSTED_MODEL, note: 'Default' },
      { id: 'openai/gpt-5-mini', note: 'Alternate' },
    ],
    complete: async (request) => {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({
          model: request.model,
          system: request.system,
          user: request.user,
          problemId: request.problemId,
          approachId: request.approachId,
          skipCache: request.skipCache === true,
          usageId: request.usageId,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        content?: string;
        cached?: boolean;
        generation?: CachedGeneration;
      } | null;
      if (response.status === 401) throw new SignInRequiredError(data?.error || 'Sign in to use free hosted generation.');
      if (response.status === 402) throw new PaywallError(data?.error || 'Upgrade to Pro to keep generating.');
      if (response.status === 429) throw new Error(data?.error || VISITOR_LIMIT_MESSAGE);
      if (!response.ok) throw new Error(data?.error || 'Hosted generation failed.');
      if (data?.cached && data.generation?.trace?.frames?.length) throw new HostedCacheHit(data.generation);
      if (!data?.content) throw new Error('The hosted model returned an empty response.');
      return data.content;
    },
  },
  {
    id: 'openai',
    label: 'OpenAI',
    keyHint: 'sk-...',
    corsNote: 'api.openai.com blocks browser calls. Set a base URL to a proxy you run, or use OpenRouter.',
    defaultBaseUrl: 'https://api.openai.com/v1/chat/completions',
    suggestions: [
      { id: 'gpt-4.1-mini', note: 'Fast default' },
      { id: 'gpt-4.1', note: 'Stronger' },
      { id: 'gpt-4o-mini', note: 'Widely available' },
    ],
    complete: chatCompletions('https://api.openai.com/v1/chat/completions', {}),
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    keyHint: 'sk-ant-...',
    corsNote: 'Browser calls need the direct-access header, which Clockstep sends.',
    defaultBaseUrl: 'https://api.anthropic.com/v1/messages',
    suggestions: [
      { id: 'claude-sonnet-4-5', note: 'Balanced' },
      { id: 'claude-haiku-4-5', note: 'Faster' },
      { id: 'claude-opus-4-5', note: 'Heavier' },
    ],
    complete: async (request) => {
      const model = assertModel(request.model);
      const url = request.baseUrl?.trim() || 'https://api.anthropic.com/v1/messages';
      const data = (await postJson(
        url,
        {
          'content-type': 'application/json',
          'x-api-key': request.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        {
          model,
          max_tokens: 4096,
          system: request.system,
          messages: [{ role: 'user', content: request.user }],
        },
      )) as { content?: { type?: string; text?: string }[] };
      const text = data.content?.find((block) => block.type === 'text')?.text;
      if (!text) throw new Error('The model returned an empty response.');
      return text;
    },
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    keyHint: 'AIza...',
    corsNote: 'The Gemini REST API accepts browser calls with a key.',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    suggestions: [
      { id: 'gemini-2.5-flash', note: 'Fast default' },
      { id: 'gemini-2.5-pro', note: 'Stronger' },
      { id: 'gemini-2.0-flash', note: 'Older flash' },
    ],
    complete: async (request) => {
      const model = assertModel(request.model);
      const base = request.baseUrl?.trim() || 'https://generativelanguage.googleapis.com';
      const url = base.includes(':generateContent')
        ? base
        : `${base.replace(/\/$/, '')}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(request.apiKey)}`;
      const data = (await postJson(
        url,
        { 'content-type': 'application/json' },
        {
          systemInstruction: { parts: [{ text: request.system }] },
          contents: [{ role: 'user', parts: [{ text: request.user }] }],
          generationConfig: { temperature: 0.2 },
        },
      )) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('\n');
      if (!text) throw new Error('The model returned an empty response.');
      return text;
    },
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    keyHint: 'sk-or-...',
    corsNote: 'One key can call many labs. Model ids look like vendor/model.',
    defaultBaseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    suggestions: [
      { id: 'deepseek/deepseek-v4-flash', note: 'Fast default' },
      { id: 'openai/gpt-5-mini', note: 'Smaller OpenAI model' },
    ],
    complete: chatCompletions(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        'http-referer': typeof location === 'undefined' ? 'https://clockstep.local' : location.origin,
        'x-title': 'Clockstep',
      },
      true,
    ),
  },
];

export function getProvider(id: string): LlmProvider {
  const found = providers.find((provider) => provider.id === id);
  if (!found) throw new Error(`Unknown provider ${id}.`);
  return found;
}
