import { afterEach, describe, expect, it, vi } from 'vitest';

const channelsList = vi.hoisted(() => vi.fn());
const memberCount = vi.hoisted(() => vi.fn());

vi.mock('googleapis', () => {
  class OAuth2 {
    setCredentials() {}
  }
  return {
    google: {
      auth: { OAuth2 },
      youtube: () => ({ channels: { list: channelsList } }),
      youtubeAnalytics: () => ({}),
      oauth2: () => ({}),
    },
    youtube_v3: {},
    oauth2_v2: {},
    youtubeAnalytics_v2: {},
  };
});

vi.mock('node-telegram-bot-api', () => ({
  default: class {
    getChatMemberCount = memberCount;
  },
}));

import { ThreadsProvider } from './threads.provider';
import { YoutubeProvider } from './youtube.provider';
import { InstagramProvider } from './instagram.provider';
import { InstagramStandaloneProvider } from './instagram.standalone.provider';
import { FacebookProvider } from './facebook.provider';
import { VkProvider } from './vk.provider';
import { VkCommunityProvider } from './vk.community.provider';
import { TiktokProvider } from './tiktok.provider';
import { TelegramProvider } from './telegram.provider';

// Shapes follow each platform's documented response, nothing is called
const answer = (body: unknown) => {
  const fetch = vi.fn().mockResolvedValue({
    status: 200,
    ok: true,
    json: async () => body,
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

afterEach(() => {
  vi.unstubAllGlobals();
  channelsList.mockReset();
  memberCount.mockReset();
});

describe('followers', () => {
  it('Threads reads followers_count without a date range', async () => {
    const fetch = answer({
      data: [{ name: 'followers_count', total_value: { value: 42 } }],
    });
    await expect(new ThreadsProvider().followers('1', 't')).resolves.toBe(42);
    const url = String(fetch.mock.calls[0][0]);
    expect(url).toContain('metric=followers_count');
    expect(url).not.toContain('since=');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('Threads throws on an error instead of storing a zero', async () => {
    answer({ error: { message: 'no permission' } });
    await expect(new ThreadsProvider().followers('1', 't')).rejects.toThrow();
  });

  it('YouTube reads subscriberCount and respects a hidden one', async () => {
    channelsList.mockResolvedValueOnce({
      data: { items: [{ statistics: { subscriberCount: '1230' } }] },
    });
    await expect(new YoutubeProvider().followers('1', 't')).resolves.toBe(1230);

    channelsList.mockResolvedValueOnce({
      data: {
        items: [
          {
            statistics: {
              subscriberCount: '0',
              hiddenSubscriberCount: true,
            },
          },
        ],
      },
    });
    await expect(
      new YoutubeProvider().followers('1', 't')
    ).resolves.toBeUndefined();
  });

  it('Instagram reads followers_count of the account', async () => {
    const fetch = answer({ followers_count: 7 });
    await expect(
      new InstagramProvider().followers('99', 'page___user')
    ).resolves.toBe(7);
    expect(String(fetch.mock.calls[0][0])).toMatch(
      /graph\.facebook\.com\/.+\/99\?fields=followers_count&access_token=page$/
    );
  });

  it('Instagram standalone asks graph.instagram.com', async () => {
    const fetch = answer({ followers_count: 8 });
    await expect(
      new InstagramStandaloneProvider().followers('99', 't')
    ).resolves.toBe(8);
    expect(String(fetch.mock.calls[0][0])).toContain('graph.instagram.com');
  });

  it('Facebook reads followers_count of the Page', async () => {
    answer({ followers_count: 9 });
    await expect(new FacebookProvider().followers('5', 't')).resolves.toBe(9);
  });

  it('VK reads the followers of a profile', async () => {
    const fetch = answer({ response: [{ id: 1, followers_count: 11 }] });
    await expect(new VkProvider().followers('1', 't')).resolves.toBe(11);
    expect(String(fetch.mock.calls[0][0])).toContain('users.get');
  });

  it('VK community reads members_count in both response shapes', async () => {
    const fetch = answer({ response: { groups: [{ members_count: 12 }] } });
    await expect(
      new VkCommunityProvider().followers('-555', 't')
    ).resolves.toBe(12);
    expect(String(fetch.mock.calls[0][0])).toContain('groups.getById');
    expect(String(fetch.mock.calls[0][1].body)).toContain('group_id=555');

    answer({ response: [{ members_count: 13 }] });
    await expect(
      new VkCommunityProvider().followers('-555', 't')
    ).resolves.toBe(13);
  });

  it('TikTok reads follower_count', async () => {
    answer({ data: { user: { follower_count: 14 } } });
    await expect(new TiktokProvider().followers('1', 't')).resolves.toBe(14);
  });

  it('Telegram counts the members of the chat', async () => {
    memberCount.mockResolvedValue(15);
    await expect(
      new TelegramProvider().followers('name', '-100')
    ).resolves.toBe(15);
    expect(memberCount).toHaveBeenCalledWith('-100');
  });
});
