'use client';

import { FC, useCallback, useMemo, useState } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  Overview,
  useChannelResult,
} from '@gitroom/frontend/components/platform-analytics/overview.hooks';
import {
  chartSeries,
  ChannelResult,
  ChannelResults,
  OverviewChannel,
} from '@gitroom/frontend/components/platform-analytics/overview.data';
import { OverviewTiles } from '@gitroom/frontend/components/platform-analytics/overview.tiles';
import { OverviewChart } from '@gitroom/frontend/components/platform-analytics/overview.chart';
import { ChannelTable } from '@gitroom/frontend/components/platform-analytics/overview.channels';
import { PostsTable } from '@gitroom/frontend/components/platform-analytics/posts.table';
import { Card } from '@gitroom/frontend/components/platform-analytics/analytics.periods';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

const ChannelLoader: FC<{
  id: string;
  days: number;
  onResult: (key: string, result: ChannelResult) => void;
}> = ({ id, days, onResult }) => {
  useChannelResult(id, days, onResult);
  return null;
};

const useReconnect = () => {
  const fetch = useFetch();
  return useCallback(
    async (channel: OverviewChannel) => {
      const { url } = await (
        await fetch(
          `/integrations/social/${channel.identifier}?refresh=${channel.internalId}`
        )
      ).json();
      window.location.href = url;
    },
    [fetch]
  );
};

export const AllChannels: FC<{
  overview: Overview;
  days: number;
  onOpen: (id: string) => void;
}> = ({ overview, days, onOpen }) => {
  const [loaded, setLoaded] = useState<ChannelResults>({});
  const reconnect = useReconnect();
  const onResult = useCallback(
    (key: string, result: ChannelResult) =>
      setLoaded((all) => ({ ...all, [key]: result })),
    []
  );
  const { channels } = overview;
  const results = useMemo<ChannelResults>(
    () =>
      Object.fromEntries(
        channels.map((c) => [c.id, loaded[`${c.id}:${days}`]])
      ),
    [channels, loaded, days]
  );
  const series = useMemo(
    () =>
      chartSeries(
        overview.from,
        overview.to,
        overview.postsByDay,
        channels,
        results
      ),
    [overview, channels, results]
  );
  const names = useMemo(
    () => Object.fromEntries(channels.map((c) => [c.id, c.name])),
    [channels]
  );

  return (
    <div className="flex flex-col gap-[16px] min-w-0">
      {channels.map((channel) => (
        <ChannelLoader
          key={`${channel.id}:${days}`}
          id={channel.id}
          days={days}
          onResult={onResult}
        />
      ))}
      <OverviewTiles channels={channels} results={results} />
      <OverviewChart series={series} channels={channels.length} />
      <ChannelTable
        channels={channels}
        results={results}
        onOpen={onOpen}
        onReconnect={reconnect}
      />
      <PostsTable key={days} days={days} channelNames={names} />
    </div>
  );
};

// Under one channel's own analytics: its posts and follower history
export const ChannelHistory: FC<{
  overview: Overview;
  days: number;
  id: string;
}> = ({ overview, days, id }) => {
  const t = useT();
  const reconnect = useReconnect();
  const channel = overview.channels.find((c) => c.id === id);
  const series = useMemo(
    () =>
      chartSeries(
        overview.from,
        overview.to,
        channel?.postsByDay || {},
        channel ? [channel] : [],
        {}
      ),
    [overview, channel]
  );

  if (!channel) {
    return null;
  }

  return (
    <div className="flex flex-col gap-[16px] min-w-0">
      {channel.needsReconnect && (
        <Card className="flex items-center justify-between gap-[12px] p-[16px] flex-wrap">
          <p className="text-[14px] text-[#b42318]">
            {t('analytics_status_reconnect', 'Needs reconnecting')}
          </p>
          <button
            type="button"
            onClick={() => reconnect(channel)}
            className="h-[36px] px-[16px] rounded-full bg-[#3a36f0] hover:bg-[#2b27d6] text-white text-[13px] font-[600]"
          >
            {t('reconnect_channel', 'Reconnect channel')}
          </button>
        </Card>
      )}
      {channel.hasFollowers && !channel.followers.length && !channel.posts ? (
        <p className="text-[13px] text-textItemBlur">
          {t(
            'analytics_no_history',
            'Follower history starts after the first daily count. Earlier days are not filled in.'
          )}
        </p>
      ) : channel.hasFollowers ? (
        <OverviewChart series={series} channels={1} followersOnly />
      ) : (
        <p className="text-[13px] text-textItemBlur">
          {t(
            'analytics_no_follower_count',
            'This platform does not give us a follower count.'
          )}
        </p>
      )}
      <PostsTable
        key={`${id}:${days}`}
        days={days}
        integration={id}
        channelNames={{ [id]: channel.name }}
      />
    </div>
  );
};
