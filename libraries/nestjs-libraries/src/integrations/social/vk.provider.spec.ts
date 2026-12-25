import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'stream';
import {
  BadBody,
  NotEnoughScopes,
  RefreshToken,
} from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { VkProvider } from './vk.provider';
import { VkCommunityProvider } from './vk.community.provider';

const TOKEN = 'fixture-access-token';
const integration = {} as any;

// VK API answers by method name, shaped like the examples on dev.vk.com
const fixtures: Record<string, any> = {
  'wall.post': { response: { post_id: 17 } },
  'wall.createComment': { response: { comment_id: 21, parent_stack: [] } },
  'photos.getWallUploadServer': {
    response: { upload_url: 'https://pu.vk.test/photo', album_id: -14 },
  },
  'photos.saveWallPhoto': {
    response: [{ id: 457239026, owner_id: -555 }],
  },
  'video.save': {
    response: {
      upload_url: 'https://ovu.vk.test/video',
      owner_id: -555,
      video_id: 456239017,
    },
  },
  'wall.getById': {
    response: { items: [{ views: { count: 10 }, likes: { count: 2 } }] },
  },
  'groups.get': {
    response: {
      count: 1,
      items: [
        {
          id: 555,
          name: 'Fixture Community',
          screen_name: 'fixture',
          photo_200: 'https://vk.test/p.jpg',
        },
      ],
    },
  },
};

const uploads: Record<string, any> = {
  'https://pu.vk.test/photo': { server: 1, photo: '[{"photo":"a"}]', hash: 'h' },
  'https://ovu.vk.test/video': { video_id: 456239017, size: 3 },
};

let calls: { url: string; body?: URLSearchParams }[];
let uploaded: { url: string; field: string }[];
let answers: Record<string, any>;
let uploadAnswers: Record<string, any>;

const json = (body: any) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
  calls = [];
  uploaded = [];
  answers = { ...fixtures };
  uploadAnswers = { ...uploads };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body as URLSearchParams });
    return json(answers[url.split('/method/')[1]]);
  });
});

afterEach(() => vi.unstubAllGlobals());

const make = <T extends VkProvider>(provider: T): T => {
  vi.spyOn(provider as any, 'getSsrfSafeAxios').mockReturnValue({
    get: async () => ({ data: Readable.from(['abc']) }),
    post: async (url: string, form: any) => {
      const field = /name="([^"]+)"/.exec(form._streams[0])![1];
      uploaded.push({ url, field });
      return { data: uploadAnswers[url] };
    },
  });
  return provider;
};

const post = (media: string[] = [], id = 'p1') =>
  [
    {
      id,
      message: 'Hello',
      settings: {},
      media: media.map((path) => ({ type: 'image', path })),
    },
  ] as any;

const sent = (method: string) =>
  Object.fromEntries(
    calls.find((c) => c.url.endsWith(`/method/${method}`))!.body!
  );

const expectTokenOnlyInBodies = () => {
  for (const { url } of [...calls, ...uploaded]) {
    expect(url).not.toContain(TOKEN);
    expect(url).not.toContain('access_token');
  }
};

describe('VK personal wall', () => {
  const provider = () => make(new VkProvider());

  it('posts text to the user wall with the token in the body', async () => {
    const [result] = await provider().post('100', TOKEN, post());

    expect(result).toMatchObject({
      postId: '17',
      releaseURL: 'https://vk.com/feed?w=wall100_17',
    });
    expect(sent('wall.post')).toEqual({
      owner_id: '100',
      message: 'Hello',
      guid: 'p1',
      access_token: TOKEN,
      v: '5.199',
    });
    expectTokenOnlyInBodies();
  });

  it('uploads a video as video_file and attaches it without a photo step', async () => {
    answers['video.save'] = {
      response: {
        upload_url: 'https://ovu.vk.test/video',
        owner_id: 100,
        video_id: 9,
      },
    };

    await provider().post('100', TOKEN, post(['https://cdn.test/a.mp4']));

    expect(uploaded).toEqual([
      { url: 'https://ovu.vk.test/video', field: 'video_file' },
    ]);
    expect(sent('video.save')).not.toHaveProperty('group_id');
    expect(sent('wall.post').attachments).toBe('video100_9');
    expect(calls.some((c) => c.url.includes('saveWallPhoto'))).toBe(false);
    expectTokenOnlyInBodies();
  });

  it('attaches a photo under the owner id VK returns', async () => {
    answers['photos.saveWallPhoto'] = {
      response: [{ id: 5, owner_id: 100 }],
    };

    await provider().post('100', TOKEN, post(['https://cdn.test/a.png']));

    expect(uploaded[0].field).toBe('photo');
    expect(sent('wall.post').attachments).toBe('photo100_5');
    expectTokenOnlyInBodies();
  });
});

describe('VK community', () => {
  const provider = () => make(new VkCommunityProvider());

  it('posts photo and video as the community, keeping their order', async () => {
    const [result] = await provider().post(
      '-555',
      TOKEN,
      post(['https://cdn.test/a.jpg', 'https://cdn.test/b.mp4'])
    );

    expect(sent('photos.getWallUploadServer').group_id).toBe('555');
    expect(sent('photos.saveWallPhoto')).toMatchObject({
      group_id: '555',
      server: '1',
      hash: 'h',
    });
    expect(sent('video.save').group_id).toBe('555');
    expect(sent('wall.post')).toMatchObject({
      owner_id: '-555',
      from_group: '1',
      attachments: 'photo-555_457239026,video-555_456239017',
    });
    expect(result.releaseURL).toBe('https://vk.com/feed?w=wall-555_17');
    expectTokenOnlyInBodies();
  });

  it('comments as the community', async () => {
    const [result] = await provider().comment(
      '-555',
      '17',
      undefined,
      TOKEN,
      post([], 'c1'),
      integration
    );

    expect(sent('wall.createComment')).toMatchObject({
      owner_id: '-555',
      post_id: '17',
      from_group: '555',
      guid: 'c1',
    });
    expect(result.postId).toBe('21');
    expectTokenOnlyInBodies();
  });

  it('reads analytics of the community wall post', async () => {
    const result = await provider().postAnalytics('-555', TOKEN, '17', 7);

    expect(sent('wall.getById').posts).toBe('-555_17');
    expect(result.map((r) => r.label)).toEqual(['Views', 'Likes']);
    expectTokenOnlyInBodies();
  });

  it('refuses to publish before a community is picked', async () => {
    await expect(
      provider().post('vk-community_100', TOKEN, post())
    ).rejects.toThrow(BadBody);
    expect(calls).toHaveLength(0);
  });

  it('lists managed communities and stores the picked one as -id', async () => {
    await expect(provider().pages(TOKEN)).resolves.toEqual([
      {
        id: '555',
        name: 'Fixture Community',
        username: 'fixture',
        picture: 'https://vk.test/p.jpg',
      },
    ]);
    expect(sent('groups.get')).toMatchObject({ filter: 'editor' });

    await expect(
      provider().fetchPageInformation(TOKEN, { page: '555' })
    ).resolves.toMatchObject({ id: '-555', access_token: TOKEN });
    await expect(
      provider().fetchPageInformation(TOKEN, { page: '999' })
    ).resolves.toMatchObject({ id: '' });
    await expect(provider().reConnect('x', '-999', TOKEN)).rejects.toThrow(
      'no longer manage'
    );
    expectTokenOnlyInBodies();
  });

  it('does not connect when VK did not grant the wall right', async () => {
    const authenticate = vi
      .spyOn(VkProvider.prototype, 'authenticate')
      .mockResolvedValueOnce({ id: '100', scope: 'vkid.personal_info' } as any)
      .mockResolvedValueOnce({ id: '100', scope: 'wall groups' } as any);
    const params = { code: 'c&&&&d', codeVerifier: 'v' };

    await expect(provider().authenticate(params)).rejects.toThrow(
      NotEnoughScopes
    );
    await expect(provider().authenticate(params)).resolves.toEqual({
      id: 'vk-community_100',
    });
    authenticate.mockRestore();
  });

  it('signs in with its own redirect address and rights', async () => {
    vi.stubEnv('FRONTEND_URL', 'https://social.test');

    const { url } = await provider().generateAuthUrl();

    expect(url).toContain(
      encodeURIComponent('https://social.test/integrations/social/vk-community')
    );
    expect(url).toContain('groups');
    vi.unstubAllEnvs();
  });
});

it('asks only for the rights that publishing uses', () => {
  expect(make(new VkProvider()).scopes).toEqual([
    'vkid.personal_info',
    'wall',
    'photos',
    'video',
  ]);
});

describe('VK errors', () => {
  const provider = () => make(new VkCommunityProvider());
  const fail = async (code: number, media: string[] = []) => {
    const method = media.length ? 'photos.getWallUploadServer' : 'wall.post';
    answers[method] = {
      error: {
        error_code: code,
        error_msg: 'fixture error',
        request_params: [{ key: 'access_token', value: TOKEN }],
      },
    };
    return provider()
      .post('-555', TOKEN, post(media))
      .then(
        () => {
          throw new Error('should have failed');
        },
        (err) => err
      );
  };

  it('asks for a reconnect on an expired token', async () => {
    expect(await fail(5)).toBeInstanceOf(RefreshToken);
  });

  it.each([1, 6, 9, 10, 29])('leaves error %i to be retried', async (code) => {
    const error = await fail(code);

    expect(error).not.toBeInstanceOf(BadBody);
    expect(error.message).toBe('fixture error');
  });

  it.each([7, 15, 204])('explains the missing right on %i', async (code) => {
    const error = await fail(code, ['https://cdn.test/a.jpg']);

    expect(error).toBeInstanceOf(BadBody);
    expect(error.message).toContain('VK denied access');
  });

  it('keeps the VK message for other errors and never stores the token', async () => {
    const error = await fail(100);

    expect(error.message).toBe('fixture error');
    expect(JSON.stringify(error.details)).not.toContain(TOKEN);
  });

  it('does not publish when the upload returns nothing', async () => {
    uploadAnswers['https://pu.vk.test/photo'] = { photo: '[]' };

    await expect(
      provider().post('-555', TOKEN, post(['https://cdn.test/a.jpg']))
    ).rejects.toThrow('VK did not accept the media file');
    expect(calls.some((c) => c.url.endsWith('wall.post'))).toBe(false);
  });

  it('does not publish when the video upload fails', async () => {
    uploadAnswers['https://ovu.vk.test/video'] = { error_code: 22 };

    await expect(
      provider().post('-555', TOKEN, post(['https://cdn.test/a.mp4']))
    ).rejects.toThrow(BadBody);
    expect(calls.some((c) => c.url.endsWith('wall.post'))).toBe(false);
  });

  it('allows ten media at most', async () => {
    const media = Array(11).fill({ path: 'a.jpg' });

    await expect(provider().checkValidity([media])).resolves.toContain('10');
    await expect(provider().checkValidity([media.slice(1)])).resolves.toBe(
      true
    );
  });
});
