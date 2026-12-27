import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { TikTokDto } from './tiktok.dto';
import {
  commercialLabel,
  commercialProblem,
  consentKind,
  isDirectPost,
  publishBlock,
  TIKTOK_MESSAGES,
} from './tiktok.rules';

const saved = {
  title: '',
  privacy_level: 'SELF_ONLY',
  duet: false,
  stitch: false,
  comment: false,
  autoAddMusic: 'no',
  disclose: false,
  brand_content_toggle: false,
  brand_organic_toggle: false,
  content_posting_method: 'DIRECT_POST',
};

const messages = async (settings: object) =>
  (await validate(plainToInstance(TikTokDto, settings))).flatMap((e) =>
    Object.values(e.constraints || {})
  );

describe('TikTok settings validation', () => {
  it('accepts an explicit choice', async () => {
    await expect(messages(saved)).resolves.toEqual([]);
  });

  it('accepts settings saved before the disclose flag existed', async () => {
    const { disclose, ...old } = saved;
    await expect(
      messages({ ...old, comment: true, privacy_level: 'PUBLIC_TO_EVERYONE' })
    ).resolves.toEqual([]);
  });

  it.each([undefined, '', 'EVERYONE'])(
    'refuses a direct post with privacy %s',
    async (privacy_level) => {
      const found = await messages({ ...saved, privacy_level });
      expect(found).toContain(TIKTOK_MESSAGES.privacy);
    }
  );

  it('refuses a missing posting method without a privacy level', async () => {
    const found = await messages({
      ...saved,
      privacy_level: undefined,
      content_posting_method: undefined,
    });
    expect(found).toContain(TIKTOK_MESSAGES.privacy);
  });

  it('needs no privacy level for an upload to the inbox', async () => {
    await expect(
      messages({
        ...saved,
        privacy_level: '',
        content_posting_method: 'UPLOAD',
      })
    ).resolves.toEqual([]);
  });

  it('needs a choice when the disclosure is on', async () => {
    await expect(messages({ ...saved, disclose: true })).resolves.toContain(
      TIKTOK_MESSAGES.commercial
    );
  });

  it('refuses branded content that only the author sees', async () => {
    await expect(
      messages({ ...saved, disclose: true, brand_content_toggle: true })
    ).resolves.toContain(TIKTOK_MESSAGES.brandedPrivate);
  });
});

describe('TikTok rules', () => {
  it('only an explicit UPLOAD is not a direct post', () => {
    expect(isDirectPost({})).toBe(true);
    expect(isDirectPost({ content_posting_method: 'UPLOAD' })).toBe(false);
  });

  it('labels by choice', () => {
    expect(commercialLabel({ brand_organic_toggle: true })).toBe('promotional');
    expect(commercialLabel({ brand_content_toggle: true })).toBe('paid');
    expect(
      commercialLabel({
        brand_content_toggle: true,
        brand_organic_toggle: true,
      })
    ).toBe('paid');
    expect(commercialLabel({})).toBeUndefined();
  });

  it('asks for the branded content policy only for branded content', () => {
    expect(consentKind({ brand_organic_toggle: true })).toBe('music');
    expect(consentKind({ brand_content_toggle: true })).toBe('branded');
  });

  it('has no commercial problem for an upload', () => {
    expect(
      commercialProblem({ disclose: true, content_posting_method: 'UPLOAD' })
    ).toBeUndefined();
  });

  const ready = {
    settings: saved,
    needsCreator: true,
    creator: {
      canPost: true,
      privacyOptions: ['SELF_ONLY'],
      maxVideoDuration: 60,
    },
    failed: false,
    duration: 30 as number | null | undefined,
  };

  it.each([
    [{}, undefined],
    [{ creator: undefined }, 'loading'],
    [{ creator: undefined, failed: true }, 'failed'],
    [{ creator: { canPost: false } }, 'cannot_post'],
    [{ duration: 61 }, 'too_long'],
    [{ duration: null }, 'loading'],
    [{ duration: undefined }, undefined],
    [{ settings: { ...saved, disclose: true } }, 'commercial'],
    [
      { settings: { ...saved, brand_content_toggle: true } },
      'branded_private',
    ],
    [
      { settings: { ...saved, privacy_level: 'PUBLIC_TO_EVERYONE' } },
      'privacy_unavailable',
    ],
    [{ needsCreator: false, creator: undefined }, undefined],
    [
      {
        creator: undefined,
        settings: { ...saved, content_posting_method: 'UPLOAD' },
      },
      undefined,
    ],
  ])('blocks publishing: %j', (change, expected) => {
    expect(publishBlock({ ...ready, ...change } as any)).toBe(expected);
  });
});
