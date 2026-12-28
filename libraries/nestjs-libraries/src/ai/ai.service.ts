import { BadRequestException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  AiActor,
  AiUsageService,
} from '@gitroom/nestjs-libraries/database/prisma/ai-usage/ai.usage.service';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import {
  AI_TEXT_MAX,
  AiTextDto,
} from '@gitroom/nestjs-libraries/dtos/ai/ai.text.dto';
import { OpenRouterClient } from './openrouter.client';
import {
  AiKind,
  aiImageModel,
  aiTextModel,
  aiTranslateModel,
} from './ai.config';
import {
  composerPrompt,
  InboxDraftInput,
  inboxPrompt,
  threadPrompt,
  translatePrompt,
} from './ai.prompts';
import { splitText } from './split.text';

export const AI_PICTURE_PROMPT_MAX = 4000;
// bounds what one answer can cost
const MAX_TOKENS = 4000;
// one answer holds the translations of up to 40 texts of 1000 characters
const TRANSLATION_MAX_TOKENS = 32_000;

const textAnswer = z.object({ text: z.string().min(1) });
const threadAnswer = z.object({ posts: z.array(z.string()).min(1) });
const repliesAnswer = z.object({
  replies: z
    .array(z.object({ text: z.string(), translation: z.string() }))
    .min(1),
});
const translationsAnswer = z.object({
  translations: z.array(z.object({ id: z.number(), text: z.string() })),
});

const strictObject = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const parse = <T>(schema: z.ZodType<T>, content: string): T | null => {
  try {
    const result = schema.safeParse(JSON.parse(content));
    return result.success ? result.data : null;
  } catch (err) {
    return null;
  }
};

// The AI features that are open. Each call of the provider goes through the gate
@Injectable()
export class AiService {
  constructor(
    private _usage: AiUsageService,
    private _client: OpenRouterClient,
    private _inboxRepository: InboxRepository
  ) {}

  private json<T>(
    actor: AiActor,
    feature: string,
    schema: z.ZodType<T>,
    jsonSchema: object,
    prompt: { system: string; user: string },
    timeout?: number,
    {
      kind = 'text' as AiKind,
      model = aiTextModel(),
      maxTokens = MAX_TOKENS,
    } = {}
  ) {
    return this._usage.run<T>(
      { ...actor, feature, kind, model },
      async () => {
        const { content, ...usage } = await this._client.text({
          ...prompt,
          model,
          schemaName: 'answer',
          schema: jsonSchema,
          maxTokens,
          timeout,
        });
        return { ...usage, value: parse(schema, content) };
      }
    );
  }

  private textOf(
    actor: AiActor,
    feature: string,
    prompt: { system: string; user: string },
    timeout?: number
  ) {
    return this.json(
      actor,
      feature,
      textAnswer,
      strictObject({ text: { type: 'string' } }),
      prompt,
      timeout
    );
  }

  async composer(actor: AiActor, body: AiTextDto) {
    if (
      !body.text?.trim() ||
      (body.action === 'custom' && !body.instruction?.trim())
    ) {
      throw new BadRequestException('Nothing to work with');
    }
    const settings = await this._inboxRepository.getSettings(
      actor.organizationId
    );
    const { text } = await this.textOf(
      actor,
      'composer',
      composerPrompt(body, settings?.brandVoice || undefined)
    );
    return { text: text.trim() };
  }

  async inboxDraft(actor: AiActor, input: InboxDraftInput) {
    // a person is waiting for it
    const { replies } = await this.json(
      actor,
      'inbox-draft',
      repliesAnswer,
      strictObject({
        replies: {
          type: 'array',
          items: strictObject({
            text: { type: 'string' },
            translation: { type: 'string' },
          }),
        },
      }),
      inboxPrompt(input),
      30_000
    );
    return replies;
  }

  async translate(
    actor: AiActor,
    texts: { id: number; text: string }[],
    language: string
  ) {
    const { translations } = await this.json(
      actor,
      'translation',
      translationsAnswer,
      strictObject({
        translations: {
          type: 'array',
          items: strictObject({
            id: { type: 'integer' },
            text: { type: 'string' },
          }),
        },
      }),
      translatePrompt(texts, language),
      undefined,
      {
        kind: 'translation',
        model: aiTranslateModel(),
        maxTokens: TRANSLATION_MAX_TOKENS,
      }
    );
    return translations;
  }

  async separatePosts(actor: AiActor, content: string, length: number) {
    if (!content?.trim() || content.length > AI_TEXT_MAX) {
      throw new BadRequestException(
        `The post must have 1 to ${AI_TEXT_MAX} characters`
      );
    }
    const { posts } = await this.json(
      actor,
      'thread',
      threadAnswer,
      strictObject({ posts: { type: 'array', items: { type: 'string' } } }),
      threadPrompt(content, length)
    );
    return { posts: posts.flatMap((post) => splitText(post, length)) };
  }

  picture(actor: AiActor, prompt: string, vertical = false) {
    if (
      typeof prompt !== 'string' ||
      !prompt.trim() ||
      prompt.length > AI_PICTURE_PROMPT_MAX
    ) {
      throw new BadRequestException(
        `The description must have 1 to ${AI_PICTURE_PROMPT_MAX} characters`
      );
    }
    const model = aiImageModel();
    return this._usage.run(
      { ...actor, feature: 'picture', kind: 'picture', model },
      async () => {
        const { b64, mediaType, ...usage } = await this._client.picture({
          model,
          prompt,
          aspectRatio: vertical ? '9:16' : '1:1',
        });
        return { ...usage, value: b64 ? { b64, mediaType } : null };
      }
    );
  }
}
