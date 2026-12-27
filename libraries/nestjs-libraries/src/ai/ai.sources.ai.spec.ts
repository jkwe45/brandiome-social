// Walks the sources: a paid AI provider may only be reached through the gate,
// or from upstream code that is closed. An upstream update that adds a client
// or a model fails here until somebody decides
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { describe, expect, it } from 'vitest';
import { UPSTREAM_AI_OPEN } from '@gitroom/helpers/utils/ai.closed';

const root = join(__dirname, '../../../..');

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', 'dist', '.next'].includes(entry.name)) {
      return [];
    }
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return walk(path);
    }
    return /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(spec|test|d)\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });

const sources = ['apps', 'libraries']
  .flatMap((dir) => walk(join(root, dir)))
  .map((path) => ({
    file: relative(root, path),
    code: readFileSync(path, 'utf8'),
  }));

const filesWith = (pattern: RegExp) =>
  sources
    .filter(({ code }) => pattern.test(code))
    .map(({ file }) => file)
    .sort();

const lib = 'libraries/nestjs-libraries/src';

describe('AI providers in the sources', () => {
  it('has the upstream paths closed', () => {
    expect(UPSTREAM_AI_OPEN).toBe(false);
  });

  it('reads no OpenAI key anywhere', () => {
    expect(filesWith(/env\.OPENAI_API_KEY/)).toEqual([]);
  });

  it('builds upstream clients only with the closed key', () => {
    const builders =
      /new (OpenAI|ChatOpenAI|DallEAPIWrapper|OpenAIEmbeddings|Anthropic|ChatAnthropic|GoogleGenerativeAI)\(|createOpenAI\(/;
    expect(filesWith(builders)).toEqual(
      [
        `${lib}/agent/agent.graph.insert.service.ts`,
        `${lib}/agent/agent.graph.service.ts`,
        `${lib}/chat/load.tools.service.ts`,
        `${lib}/database/prisma/autopost/autopost.service.ts`,
        `${lib}/openai/openai.service.ts`,
      ].sort()
    );
    for (const { code } of sources.filter((s) => builders.test(s.code))) {
      expect(code).toContain('apiKey: CLOSED_AI_KEY');
    }
    // the default instance of the AI SDK reads the key from the environment
    expect(filesWith(/import \{[^}]*\bopenai\b[^}]*\} from '@ai-sdk/)).toEqual(
      []
    );
  });

  it('refuses the copilot routes, whose adapter reads the environment', () => {
    expect(filesWith(/OpenAIAdapter\(/)).toEqual([
      'apps/backend/src/api/routes/copilot.controller.ts',
    ]);
    const code = sources.find((s) =>
      s.file.endsWith('copilot.controller.ts')
    )!.code;
    expect(code.match(/assertUpstreamAi\(\);/g)).toHaveLength(4);
  });

  it('reaches OpenRouter only from its client, used only behind the gate', () => {
    expect(filesWith(/openrouter\.ai\/api/)).toEqual([
      `${lib}/ai/openrouter.client.ts`,
    ]);
    expect(filesWith(/\bOpenRouterClient\b/)).toEqual(
      [
        `${lib}/ai/ai.service.ts`,
        `${lib}/ai/openrouter.client.ts`,
        `${lib}/database/prisma/database.module.ts`,
      ].sort()
    );
    const service = sources.find((s) => s.file === `${lib}/ai/ai.service.ts`)!;
    // every call of the client sits inside a run of the gate
    expect(service.code.match(/this\._client\./g)!.length).toBe(
      service.code.match(/this\._usage\.run\b/g)!.length
    );
  });

  it('knows every other provider address', () => {
    expect(
      filesWith(
        /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis|api\.elevenlabs\.io|fal\.run|api\.evolink|api\.deepgram|new TavilySearch/
      )
    ).toEqual(
      [
        // closed: the post generator
        `${lib}/agent/agent.graph.service.ts`,
        // closed: AI video and slides
        `${lib}/openai/fal.service.ts`,
        `${lib}/videos/images-slides/images.slides.ts`,
        `${lib}/videos/seedance/seedance.ts`,
        // closed: clipping
        `${lib}/deepgram/deepgram.service.ts`,
      ]
        .filter((file) => sources.some((s) => s.file === file))
        .sort()
    );
  });
});
