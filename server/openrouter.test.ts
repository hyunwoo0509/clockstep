import { describe, expect, it } from 'vitest';
import { completeOpenRouter } from './openrouter.js';

describe('OpenRouter JSON mode', () => {
  it('asks for a JSON object and retries without that field if the model rejects it', async () => {
    const bodies: string[] = [];
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ''));
      const body = JSON.parse(String(init?.body ?? '{}')) as { response_format?: unknown };
      if (body.response_format) {
        return new Response(JSON.stringify({ error: { message: 'response_format is not supported for this model' } }), { status: 400 });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
    }) as typeof fetch;
    const text = await completeOpenRouter({
      apiKey: 'test-key',
      model: 'deepseek/deepseek-v4-flash',
      system: 'json only',
      user: 'invert a tree',
      maxTokens: 100,
      fetchImpl,
    });
    expect(text).toBe('{"ok":true}');
    expect(JSON.parse(bodies[0] ?? '{}').response_format).toEqual({ type: 'json_object' });
    expect(JSON.parse(bodies[1] ?? '{}').response_format).toBeUndefined();
  });
});
