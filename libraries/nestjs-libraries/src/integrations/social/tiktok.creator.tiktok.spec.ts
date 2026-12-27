import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapCreatorInfo } from './tiktok.creator';
import { TiktokProvider } from './tiktok.provider';
import { TiktokBusinessProvider } from './tiktok.business.provider';
import { TIKTOK_MESSAGES } from '../../dtos/posts/providers-settings/tiktok.rules';

const answer = (code: string, data: object = {}) => ({
  data,
  error: { code, message: '' },
});

const info = {
  creator_nickname: 'Nick',
  creator_username: 'nick',
  creator_avatar_url: 'https://example.com/a.jpg',
  privacy_level_options: ['SELF_ONLY', 'SOMETHING_NEW'],
  comment_disabled: true,
  duet_disabled: false,
  stitch_disabled: true,
  max_video_post_duration_sec: 600,
  extra: 'not passed on',
};

afterEach(() => vi.unstubAllGlobals());

describe('creator info', () => {
  it('keeps only what the screen needs', () => {
    expect(mapCreatorInfo(answer('ok', info))).toEqual({
      canPost: true,
      nickname: 'Nick',
      username: 'nick',
      avatar: 'https://example.com/a.jpg',
      privacyOptions: ['SELF_ONLY'],
      commentDisabled: true,
      duetDisabled: false,
      stitchDisabled: true,
      maxVideoDuration: 600,
    });
  });

  it.each([
    'spam_risk_too_many_posts',
    'spam_risk_user_banned_from_posting',
    'reached_active_user_cap',
  ])('tells that posting is not possible: %s', (code) => {
    expect(mapCreatorInfo(answer(code))).toEqual({
      canPost: false,
      reason: code,
    });
  });

  it('fails on any other answer', () => {
    expect(() => mapCreatorInfo(answer('internal_error'))).toThrow();
    expect(() => mapCreatorInfo({})).toThrow();
  });

  it('is a dashboard function that asks for a new token', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json(answer('access_token_invalid'))
    );
    await expect(new TiktokProvider().creatorInfo('t')).rejects.toMatchObject({
      type: 'refresh_token',
    });
    expect(
      Reflect.getMetadata(
        'custom:dashboard_function',
        TiktokProvider.prototype,
        'creatorInfo'
      )
    ).toBe(true);
  });
});

const post = (settings: object, path = 'https://example.com/a.jpg') => [
  { id: 'p', message: 'text', media: [{ path }], settings } as any,
];

const publish = async (provider: any, settings: object, path?: string) => {
  const sent: any[] = [];
  provider.fetch = async (_url: string, init: any) => {
    sent.push(JSON.parse(init.body));
    return Response.json({
      code: 0,
      data: { publish_id: 'p_pub_1', share_id: 'p_pub_1' },
    });
  };
  provider.mediaSize = async () => 100;
  provider.musicSearch = async () => [];
  await provider.postPending('id', 'token', post(settings, path), {
    internalId: 'b',
  });
  return sent[0].post_info;
};

describe.each([
  ['tiktok', () => new TiktokProvider()],
  ['tiktok-business', () => new TiktokBusinessProvider()],
])('scheduled %s photo posts', (_name, make) => {
  it.each(['PUBLIC_TO_EVERYONE', 'SELF_ONLY'])(
    'publishes the saved privacy %s',
    async (privacy_level) => {
      const sent = await publish(make(), { privacy_level, comment: true });
      expect(sent).toMatchObject({ privacy_level, disable_comment: false });
    }
  );

  it.each([undefined, ''])(
    'never publishes without a choice (%s)',
    async (privacy_level) => {
      const provider = make();
      await expect(publish(provider, { privacy_level })).rejects.toMatchObject({
        type: 'bad_body',
        message: TIKTOK_MESSAGES.privacy,
      });
    }
  );
});

describe('TikTok Business video', () => {
  const url = 'https://example.com/a.mp4';

  it.each([undefined, 'SELF_ONLY', 'MUTUAL_FOLLOW_FRIENDS'])(
    'is not published wider than saved (%s)',
    async (privacy_level) => {
      await expect(
        publish(new TiktokBusinessProvider(), { privacy_level }, url)
      ).rejects.toMatchObject({ type: 'bad_body' });
    }
  );

  it('is published when saved for everyone', async () => {
    await expect(
      publish(
        new TiktokBusinessProvider(),
        { privacy_level: 'PUBLIC_TO_EVERYONE' },
        url
      )
    ).resolves.toBeDefined();
  });

  const video = [[{ path: 'https://example.com/a.mp4' }]];
  const check = (settings: object) =>
    new TiktokBusinessProvider().checkValidity(video, settings);

  it('cannot promise a restricted audience', async () => {
    await expect(check({ privacy_level: 'SELF_ONLY' })).resolves.toBe(
      TIKTOK_MESSAGES.businessVideo
    );
  });

  it('is accepted for everyone and for the inbox', async () => {
    await expect(
      check({ privacy_level: 'PUBLIC_TO_EVERYONE' })
    ).resolves.toBe(true);
    await expect(
      check({ privacy_level: 'SELF_ONLY', content_posting_method: 'UPLOAD' })
    ).resolves.toBe(true);
  });
});
