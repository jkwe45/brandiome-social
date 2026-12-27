import { describe, expect, it } from 'vitest';
import {
  aiErrorText,
  buildAiRequest,
  hasAiLabel,
  textToNodes,
} from './ai.assistant.logic';

const base = {
  source: 'the post',
  topic: 'a topic',
  instruction: 'do it',
  tone: 'business',
  language: 'en',
  interfaceLanguage: 'ru',
};

describe('the assistant', () => {
  it('sends only what the action needs', () => {
    expect(buildAiRequest({ ...base, action: 'write' })).toEqual({
      action: 'write',
      text: 'a topic',
      interfaceLanguage: 'ru',
    });
    expect(
      buildAiRequest({
        ...base,
        action: 'tone',
        platform: 'global',
        maxLength: 0,
      })
    ).toEqual({
      action: 'tone',
      text: 'the post',
      tone: 'business',
      interfaceLanguage: 'ru',
    });
    expect(
      buildAiRequest({
        ...base,
        action: 'custom',
        platform: 'x',
        maxLength: 280,
      })
    ).toMatchObject({ instruction: 'do it', platform: 'x', maxLength: 280 });
  });

  it('never makes markup of an answer', () => {
    expect(textToNodes('<b>a</b>\r\n\nb')).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: '<b>a</b>' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
    ]);
  });

  it('offers the AI mark only where a network has it for pictures', () => {
    expect(hasAiLabel(['youtube', 'tiktok', 'telegram'])).toBe(false);
    expect(hasAiLabel(['telegram', 'threads'])).toBe(true);
  });

  it('words every refusal', () => {
    expect(aiErrorText('AI_LIMIT')[0]).toBe('ai_error_limit');
    expect(aiErrorText(undefined)[0]).toBe('ai_error_failed');
  });
});
