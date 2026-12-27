import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenRouterClient } from './openrouter.client';

const reply = (status: number, body: unknown) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
  });

describe('the OpenRouter client', () => {
  const client = new OpenRouterClient();
  const fetchStub = vi.fn();
  const sent = () => JSON.parse(fetchStub.mock.calls[0][1].body);
  const text = () =>
    client.text({
      model: 'a/b',
      system: 'S',
      user: 'U',
      schemaName: 'reply',
      schema: { type: 'object' },
      maxTokens: 100,
    });

  beforeEach(() => {
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('OPENAI_API_KEY', 'other');
    vi.stubGlobal('fetch', fetchStub);
    fetchStub.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('asks without training providers and without anything about the person', async () => {
    fetchStub.mockResolvedValue(
      reply(200, {
        choices: [{ message: { content: '{"reply":"hi"}' } }],
        usage: { cost: 0.003, prompt_tokens: 5, completion_tokens: 7 },
      })
    );
    expect(await text()).toEqual({
      content: '{"reply":"hi"}',
      costUsd: 0.003,
      tokensIn: 5,
      tokensOut: 7,
    });
    const [url, init] = fetchStub.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers).toEqual({
      Authorization: 'Bearer test-key',
      'Content-Type': 'application/json',
    });
    expect(sent()).toMatchObject({
      model: 'a/b',
      max_tokens: 100,
      provider: { data_collection: 'deny', require_parameters: true },
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'reply', strict: true },
      },
    });
    expect(sent().user).toBeUndefined();
  });

  it('leaves the cost out when the answer has none', async () => {
    fetchStub.mockResolvedValue(reply(200, { choices: [] }));
    expect(await text()).toMatchObject({ content: '', costUsd: undefined });
  });

  it.each([400, 401, 402, 429, 500, 503])(
    'says a %s was not charged',
    async (status) => {
      fetchStub.mockResolvedValue(reply(status, { error: { message: 'x' } }));
      await expect(text()).rejects.toMatchObject({ status, charged: false });
    }
  );

  it.each([
    ['a broken body', () => Promise.resolve(reply(200, 'not json'))],
    ['a timeout', () => Promise.reject(new Error('timeout'))],
  ])('does not promise anything about %s', async (_, answer) => {
    fetchStub.mockImplementation(answer);
    await expect(text()).rejects.toMatchObject({ charged: true });
  });

  it('makes one picture', async () => {
    fetchStub.mockResolvedValue(
      reply(200, {
        data: [{ b64_json: 'AAAA', media_type: 'image/jpeg' }],
        usage: { cost: 0.04, prompt_tokens: 1, completion_tokens: 2 },
      })
    );
    expect(
      await client.picture({ model: 'g/i', prompt: 'cat', aspectRatio: '9:16' })
    ).toMatchObject({ b64: 'AAAA', mediaType: 'image/jpeg', costUsd: 0.04 });
    expect(fetchStub.mock.calls[0][0]).toBe(
      'https://openrouter.ai/api/v1/images'
    );
    expect(sent()).toEqual({
      model: 'g/i',
      prompt: 'cat',
      aspect_ratio: '9:16',
      n: 1,
    });
  });

  it('does not take a picture that is not a picture', async () => {
    fetchStub.mockResolvedValue(
      reply(200, { data: [{ b64_json: 'AAAA', media_type: 'image/svg+xml' }] })
    );
    expect(
      await client.picture({ model: 'g/i', prompt: 'cat', aspectRatio: '1:1' })
    ).toMatchObject({ b64: '' });
  });
});
