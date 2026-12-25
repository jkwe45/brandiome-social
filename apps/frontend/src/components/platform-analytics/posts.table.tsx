'use client';

import { FC, useState } from 'react';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  engagementRate,
  MetricValues,
  toCsv,
} from '@gitroom/helpers/analytics/metrics';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { dayMonthFormat } from '@gitroom/frontend/components/layout/dayjs.locale';
import { useJson } from '@gitroom/frontend/components/platform-analytics/overview.hooks';
import { Card } from '@gitroom/frontend/components/platform-analytics/analytics.periods';
import { SortHeader } from '@gitroom/frontend/components/platform-analytics/overview.channels';
import {
  formatCount,
  formatRate,
} from '@gitroom/frontend/components/platform-analytics/overview.tiles';

interface Post {
  id: string;
  integrationId: string;
  content: string;
  image: string;
  publishDate: string;
  releaseURL?: string | null;
  metrics?: MetricValues;
}

interface PostsPage {
  total: number;
  pages: number;
  posts: Post[];
}

const isVideo = (path: string) => /\.(mp4|mov|webm)(\?|$)/i.test(path);
const isLink = (url?: string | null) => /^https?:\/\//i.test(url || '');

const METRICS = ['views', 'reactions', 'comments', 'reposts'] as const;

const useColumnNames = () => {
  const t = useT();
  return {
    views: t('analytics_views', 'Views'),
    reactions: t('analytics_reactions', 'Reactions'),
    comments: t('analytics_comments', 'Comments'),
    reposts: t('analytics_reposts', 'Reposts'),
    engagement: t('analytics_engagement', 'Engagement'),
  };
};

const Thumbnail: FC<{ path: string }> = ({ path }) => {
  const mediaDirectory = useMediaDirectory();
  const className = 'w-[44px] h-[44px] rounded-[8px] object-cover shrink-0';
  if (!path) {
    return <div className={`${className} bg-newBgLineColor`} />;
  }
  return isVideo(path) ? (
    <video src={mediaDirectory.set(path)} className={className} muted />
  ) : (
    <img src={mediaDirectory.set(path)} alt="" className={className} />
  );
};

const ExportButton: FC<{
  days: number;
  integration?: string;
  names: Record<string, string>;
}> = ({ days, integration, names }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const columns = useColumnNames();
  const [loading, setLoading] = useState(false);

  const download = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `/analytics/posts/export?date=${days}${
          integration ? `&integration=${integration}` : ''
        }`
      );
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      const { posts } = (await response.json()) as { posts: Post[] };
      const csv = toCsv([
        [
          t('analytics_csv_date', 'Date'),
          t('analytics_channel', 'Channel'),
          t('analytics_csv_text', 'Text'),
          t('analytics_csv_link', 'Link'),
          ...METRICS.map((code) => columns[code]),
          `${columns.engagement}, %`,
        ],
        ...posts.map((post) => [
          dayjs(post.publishDate).format('YYYY-MM-DD HH:mm'),
          names[post.integrationId] || '',
          post.content,
          post.releaseURL || '',
          ...METRICS.map((code) => post.metrics?.[code]),
          engagementRate(post.metrics || {})?.rate.toFixed(2),
        ]),
      ]);
      const url = URL.createObjectURL(
        // the byte order mark makes spreadsheets read it as UTF-8
        new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `posts-${days}d-${dayjs().format('YYYY-MM-DD')}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toaster.show(
        t('analytics_export_failed', 'Could not export the posts'),
        'warning'
      );
    }
    setLoading(false);
  };

  return (
    <button
      type="button"
      onClick={download}
      disabled={loading}
      data-tooltip-id="tooltip"
      data-tooltip-content={t(
        'analytics_export_hint',
        'Numbers are included for the 50 newest posts, the other rows have dates, text and links.'
      )}
      className="h-[36px] px-[16px] rounded-full border border-newTableBorder text-[13px] font-[600] disabled:opacity-50"
    >
      {t('analytics_export', 'Download CSV')}
    </button>
  );
};

// Every post of the period published through this service, a page at a time.
// The numbers are asked from the platforms for the shown page only
export const PostsTable: FC<{
  days: number;
  integration?: string;
  channelNames: Record<string, string>;
}> = ({ days, integration, channelNames }) => {
  const t = useT();
  const columns = useColumnNames();
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{
    key: 'date' | 'channel';
    dir: 'asc' | 'desc';
  }>({ key: 'date', dir: 'desc' });

  const { data, error, isLoading } = useJson<PostsPage>(
    `/analytics/posts?date=${days}&page=${page}&sort=${sort.key}&dir=${
      sort.dir
    }${integration ? `&integration=${integration}` : ''}`
  );
  const ids = data?.posts.map((post) => post.id).join(',');
  const { data: metrics, isLoading: loadingMetrics } = useJson<
    Record<string, MetricValues>
  >(ids ? `/analytics/posts/metrics?date=${days}&ids=${ids}` : null);

  const choose = (key: 'date' | 'channel') => {
    setPage(0);
    setSort((current) => ({
      key,
      dir: current.key === key && current.dir === 'desc' ? 'asc' : 'desc',
    }));
  };
  const heading = 'px-[8px] py-[10px] font-[500] text-end text-textItemBlur';

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-[12px] p-[16px] pb-[8px] flex-wrap">
        <h3 className="text-[15px] font-[600]">
          {t('analytics_posts', 'Posts')}
          {!!data?.total && (
            <span className="text-textItemBlur font-[400]"> {data.total}</span>
          )}
        </h3>
        {!!data?.total && (
          <ExportButton
            days={days}
            integration={integration}
            names={channelNames}
          />
        )}
      </div>

      {isLoading ? (
        <div className="m-[16px] h-[120px] rounded-[8px] bg-newBgLineColor animate-pulse" />
      ) : error || !data ? (
        <p className="p-[16px] text-[14px] text-[#b42318]">
          {t('analytics_posts_failed', 'Could not load the posts')}
        </p>
      ) : !data.total ? (
        <p className="p-[16px] pt-[8px] text-[14px] text-textItemBlur">
          {t(
            'analytics_posts_empty',
            'Nothing here yet. This table lists posts published from this service.'
          )}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-newTableBorder text-[12px]">
                  <th className="px-[8px] py-[10px] text-start font-[500] text-textItemBlur">
                    {t('analytics_post', 'Post')}
                  </th>
                  {!integration && (
                    <SortHeader
                      label={t('analytics_channel', 'Channel')}
                      active={sort.key === 'channel'}
                      dir={sort.dir}
                      onClick={() => choose('channel')}
                      className="text-start"
                    />
                  )}
                  <SortHeader
                    label={t('analytics_csv_date', 'Date')}
                    active={sort.key === 'date'}
                    dir={sort.dir}
                    onClick={() => choose('date')}
                    className="text-start"
                  />
                  {METRICS.map((code) => (
                    <th key={code} className={heading}>
                      {columns[code]}
                    </th>
                  ))}
                  <th className={heading}>{columns.engagement}</th>
                </tr>
              </thead>
              <tbody>
                {data.posts.map((post) => {
                  const values = metrics?.[post.id] || {};
                  const rate = engagementRate(values);
                  return (
                    <tr
                      key={post.id}
                      className="border-b border-newTableBorder last:border-0"
                    >
                      <td className="px-[8px] py-[10px]">
                        <div className="flex gap-[10px] items-center min-w-[180px] max-w-[220px]">
                          <Thumbnail path={post.image} />
                          <div className="min-w-0">
                            <div className="truncate">{post.content}</div>
                            {isLink(post.releaseURL) && (
                              <a
                                href={post.releaseURL!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[12px] text-textItemFocused underline"
                              >
                                {t('analytics_open_original', 'Open original')}
                              </a>
                            )}
                          </div>
                        </div>
                      </td>
                      {!integration && (
                        <td className="px-[8px] py-[10px] max-w-[100px] truncate">
                          {channelNames[post.integrationId]}
                        </td>
                      )}
                      <td className="px-[8px] py-[10px] whitespace-nowrap">
                        {dayjs(post.publishDate).format(dayMonthFormat())}
                      </td>
                      {[...METRICS, 'engagement' as const].map((code) => (
                        <td
                          key={code}
                          className="px-[8px] py-[10px] text-end tabular-nums whitespace-nowrap"
                        >
                          {loadingMetrics ? (
                            <span className="inline-block w-[32px] h-[12px] rounded-[4px] bg-newBgLineColor animate-pulse" />
                          ) : code === 'engagement' ? (
                            <>
                              {formatRate(rate?.rate)}
                              {rate?.lowData && (
                                <div className="text-[11px] text-textItemBlur">
                                  {t('analytics_low_data', 'too little data')}
                                </div>
                              )}
                            </>
                          ) : (
                            formatCount(values[code])
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.pages > 1 && (
            <div className="flex items-center justify-end gap-[12px] p-[12px] text-[13px]">
              <span className="text-textItemBlur">
                {t('analytics_page', 'Page {{page}} of {{pages}}', {
                  page: page + 1,
                  pages: data.pages,
                })}
              </span>
              {[
                [t('analytics_back', 'Back'), page - 1, page === 0] as const,
                [
                  t('analytics_next', 'Next'),
                  page + 1,
                  page + 1 >= data.pages,
                ] as const,
              ].map(([label, target, disabled]) => (
                <button
                  type="button"
                  key={label}
                  disabled={disabled}
                  onClick={() => setPage(target)}
                  className="h-[32px] px-[14px] rounded-full border border-newTableBorder font-[600] disabled:opacity-40"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
};
