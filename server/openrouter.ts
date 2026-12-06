const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export class OpenRouterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

export async function completeOpenRouter(args: {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const doFetch = args.fetchImpl ?? fetch;
  const messages = [
    { role: 'system', content: args.system },
    { role: 'user', content: args.user },
  ];
  const baseBody = {
    model: args.model,
    max_tokens: args.maxTokens,
    temperature: 0.2,
    messages,
  };
  let response: Response;
  try {
    response = await doFetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${args.apiKey}`,
        'http-referer': 'https://clockstep.app',
        'x-title': 'Clockstep',
      },
      body: JSON.stringify({ ...baseBody, response_format: { type: 'json_object' } }),
    });
  } catch {
    throw new OpenRouterError('The hosted model could not be reached. Try again soon or add your own key.');
  }

  if (!response.ok) {
    const failed = await response.text();
    if (/response_format|json_object/i.test(failed)) {
      try {
        response = await doFetch(OPENROUTER_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${args.apiKey}`,
            'http-referer': 'https://clockstep.app',
            'x-title': 'Clockstep',
          },
          body: JSON.stringify(baseBody),
        });
      } catch {
        throw new OpenRouterError('The hosted model could not be reached. Try again soon or add your own key.');
      }
    } else {
      response = new Response(failed, { status: response.status });
    }
  }

  const text = await response.text();
  let data: { choices?: { message?: { content?: string } }[]; error?: { message?: string } | string } | null = null;
  try {
    data = JSON.parse(text) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } | string };
  } catch {
    data = null;
  }
  if (!response.ok) {
    const detail = typeof data?.error === 'string' ? data.error : data?.error?.message;
    const safe = detail ? detail.slice(0, 240) : `HTTP ${response.status}`;
    throw new OpenRouterError(`The hosted model returned an error (${safe}).`);
  }
  const content = data?.choices?.[0]?.message?.content;
  if (!content || !content.trim()) throw new OpenRouterError('The hosted model returned an empty response.');
  return content;
}
