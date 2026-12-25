import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { formatMetric } from '@gitroom/frontend/components/platform-analytics/analytics.metric';
import {
  ChannelResults,
  engagementTile,
  followersTile,
  metricTile,
  OverviewChannel,
  percentChange,
  Tile,
} from '@gitroom/frontend/components/platform-analytics/overview.data';
import i18next from '@gitroom/react/translation/i18next';
import {
  formatNumber,
  formatPercent,
} from '@gitroom/frontend/components/platform-analytics/number.format';
import { Card } from '@gitroom/frontend/components/platform-analytics/analytics.periods';

export const formatCount = (value?: number) =>
  value === undefined ? '–' : formatMetric(value, {});

export const formatRate = (value?: number) =>
  value === undefined
    ? '–'
    : formatPercent(value, i18next.resolvedLanguage);

export const Info: FC<{ text: string }> = ({ text }) => (
  <button
    type="button"
    aria-label={text}
    data-tooltip-id="tooltip"
    data-tooltip-content={text}
    className="shrink-0 w-[18px] h-[18px] rounded-full border border-newTableBorder text-[11px] leading-[16px] text-textItemBlur normal-case"
  >
    i
  </button>
);

const Change: FC<{ value?: number; unit: 'percent' | 'count' | 'points' }> = ({
  value,
  unit,
}) => {
  const t = useT();
  if (value === undefined) {
    return null;
  }
  const size = Math.abs(value);
  const text =
    unit === 'count'
      ? formatMetric(size, {})
      : unit === 'points'
      ? t('analytics_points', '{{value}} pts', {
          value: formatNumber(
            Math.round(size * 10) / 10,
            i18next.resolvedLanguage,
            false
          ),
        })
      : size >= 1000
      ? `>${formatPercent(999, i18next.resolvedLanguage)}`
      : formatPercent(size, i18next.resolvedLanguage);
  return (
    <span
      className={clsx(
        'inline-flex gap-[2px] px-[6px] rounded-[6px] font-[600] whitespace-nowrap',
        value >= 0
          ? 'text-[#05603a] bg-[#32d583]/10'
          : 'text-[#b42318] bg-[#c4241a]/10'
      )}
    >
      {value >= 0 ? '▲' : '▼'} {text}
    </span>
  );
};

const Box: FC<{
  title: string;
  hint: string;
  value: string;
  tile?: Tile & { lowData?: boolean };
  unit: 'percent' | 'count' | 'points';
  change?: number;
  note?: string;
  loading?: boolean;
}> = ({ title, hint, value, tile, unit, change, note, loading }) => {
  const t = useT();
  return (
    <Card className="flex flex-col gap-[6px] p-[16px] mobile:p-[12px]">
      <div className="flex items-center justify-between gap-[8px] text-[13px] font-[500] text-textItemBlur">
        <span className="truncate">{title}</span>
        <Info text={hint} />
      </div>
      {loading ? (
        <div className="h-[32px] rounded-[8px] bg-newBgLineColor animate-pulse" />
      ) : (
        <div className="text-[26px] leading-[32px] font-[600] tabular-nums">
          {value}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-[6px] min-h-[18px] text-[12px] text-textItemBlur">
        <Change value={change} unit={unit} />
        {note && <span>{note}</span>}
        {tile && tile.reporting < tile.total && (
          <span>
            {t(
              'analytics_reporting',
              'from {{reporting}} of {{count}} channels',
              {
                reporting: tile.reporting,
                count: tile.total,
              }
            )}
          </span>
        )}
      </div>
    </Card>
  );
};

export const OverviewTiles: FC<{
  channels: OverviewChannel[];
  results: ChannelResults;
}> = ({ channels, results }) => {
  const t = useT();
  const loading = channels.every((channel) => !results[channel.id]);
  const posts = channels.reduce((all, channel) => all + channel.posts, 0);
  const previousPosts = channels.reduce(
    (all, channel) => all + channel.previousPosts,
    0
  );
  const followers = followersTile(channels);
  const engagement = engagementTile(channels, results);

  const platform = (
    code: 'views' | 'reactions' | 'comments' | 'reposts',
    title: string,
    hint: string
  ) => {
    const tile = metricTile(channels, results, code);
    return (
      <Box
        key={code}
        title={title}
        hint={hint}
        value={formatCount(tile.value)}
        tile={tile}
        change={tile.change}
        unit="percent"
        loading={loading}
      />
    );
  };

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] mobile:grid-cols-2 gap-[12px] mobile:gap-[8px]">
      <Box
        title={t('analytics_posts', 'Posts')}
        hint={t(
          'analytics_hint_posts',
          'Posts published through this service in the period.'
        )}
        value={formatCount(posts)}
        change={percentChange(posts, previousPosts)}
        unit="percent"
      />
      <Box
        title={t('analytics_followers', 'Followers')}
        hint={t(
          'analytics_hint_followers',
          'Followers now. The change is counted from the first day we stored in this period.'
        )}
        value={formatCount(followers.value)}
        tile={followers}
        change={followers.change}
        unit="count"
      />
      {platform(
        'views',
        t('analytics_views', 'Views'),
        t(
          'analytics_hint_views',
          'How many times the content was shown, as each platform counts it.'
        )
      )}
      {platform(
        'reactions',
        t('analytics_reactions', 'Reactions'),
        t('analytics_hint_reactions', 'Likes and other reactions.')
      )}
      {platform(
        'comments',
        t('analytics_comments', 'Comments'),
        t('analytics_hint_comments', 'Comments and replies.')
      )}
      {platform(
        'reposts',
        t('analytics_reposts', 'Reposts'),
        t('analytics_hint_reposts', 'Reposts and shares.')
      )}
      <Box
        title={t('analytics_engagement', 'Engagement')}
        hint={t(
          'analytics_hint_engagement',
          'Reactions, comments, reposts, quotes and saves divided by views, times 100.'
        )}
        value={formatRate(engagement.value)}
        tile={engagement}
        change={engagement.change}
        unit="points"
        note={
          engagement.lowData
            ? t('analytics_low_data', 'too little data')
            : undefined
        }
        loading={loading}
      />
    </div>
  );
};
