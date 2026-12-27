import { Injectable } from '@nestjs/common';

// The only door to a paid AI provider. Nothing but AiService calls it, and only
// from inside AiUsageService.run

const BASE_URL = 'https://openrouter.ai/api/v1';
const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export class AiProviderError extends Error {
  // charged false: the provider answered with an error, so it cost nothing.
  // true: the request may have been carried out and billed
  constructor(readonly status: number | undefined, readonly charged: boolean) {
    super(`AI provider failed with ${status ?? 'no answer'}`);
  }
}

export interface ProviderAnswer {
  costUsd?: number;
  tokensIn: number;
  tokensOut: number;
}

const usageOf = (body: any): ProviderAnswer => {
  const cost = body?.usage?.cost;
  return {
    costUsd:
      typeof cost === 'number' && Number.isFinite(cost) && cost >= 0
        ? cost
        : undefined,
    tokensIn: Number(body?.usage?.prompt_tokens) || 0,
    tokensOut: Number(body?.usage?.completion_tokens) || 0,
  };
};

@Injectable()
export class OpenRouterClient {
  private async post(path: string, body: unknown, timeout: number) {
    let status: number | undefined;
    try {
      const response = await fetch(BASE_URL + path, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
      status = response.status;
      if (!response.ok) {
        throw new AiProviderError(status, false);
      }
      return await response.json();
    } catch (err) {
      // never the cause: it can carry the request or the answer
      throw err instanceof AiProviderError
        ? err
        : new AiProviderError(status, true);
    }
  }

  async text({
    model,
    system,
    user,
    schemaName,
    schema,
    maxTokens,
    timeout = 60_000,
  }: {
    model: string;
    system: string;
    user: string;
    schemaName: string;
    schema: object;
    maxTokens: number;
    timeout?: number;
  }) {
    const body = await this.post(
      '/chat/completions',
      {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: maxTokens,
        // some models always think, and thinking is paid for
        reasoning: { effort: 'low' },
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict: true, schema },
        },
        // no provider that trains on what it is sent, none that would drop
        // the answer format
        provider: { data_collection: 'deny', require_parameters: true },
      },
      timeout
    );

    return {
      content: String(body?.choices?.[0]?.message?.content || ''),
      ...usageOf(body),
    };
  }

  async picture({
    model,
    prompt,
    aspectRatio,
  }: {
    model: string;
    prompt: string;
    aspectRatio: '1:1' | '9:16';
  }) {
    const body = await this.post(
      '/images',
      { model, prompt, aspect_ratio: aspectRatio, n: 1 },
      180_000
    );

    const image = body?.data?.[0];
    const mediaType = String(image?.media_type || 'image/png');
    return {
      b64: PICTURE_TYPES.includes(mediaType)
        ? String(image?.b64_json || '')
        : '',
      mediaType,
      ...usageOf(body),
    };
  }
}
