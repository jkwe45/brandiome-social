'use client';

import { FC, useEffect, useRef, useState } from 'react';
import DrawChart from 'chart.js/auto';
import dayjs from 'dayjs';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  dayMonthFormat,
  dayMonthYearFormat,
} from '@gitroom/frontend/components/layout/dayjs.locale';
import { chartSeries } from '@gitroom/frontend/components/platform-analytics/overview.data';
import {
  Card,
  Segmented,
} from '@gitroom/frontend/components/platform-analytics/analytics.periods';

type Series = ReturnType<typeof chartSeries>;

const Canvas: FC<{
  series: Series;
  line: 'followers' | 'views';
  postsName: string;
  lineName: string;
}> = ({ series, line, postsName, lineName }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!ref.current) {
      return;
    }
    const text = '#5a6272';
    const chart = new DrawChart(ref.current, {
      data: {
        labels: series.days,
        datasets: [
          {
            type: 'line',
            label: lineName,
            data: series[line],
            borderColor: '#3a36f0',
            backgroundColor: '#3a36f0',
            borderWidth: 2,
            // a single stored day is a point, not a line
            pointRadius:
              series[line].filter((v) => v !== null).length > 1 ? 0 : 4,
            pointHoverRadius: 4,
            spanGaps: true,
            yAxisID: 'y',
          },
          {
            type: 'bar',
            label: postsName,
            data: series.posts,
            backgroundColor: '#c4c3fa',
            borderRadius: 4,
            maxBarThickness: 28,
            yAxisID: 'posts',
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: text,
              maxTicksLimit: 7,
              maxRotation: 0,
              callback: (value) =>
                dayjs(series.days[Number(value)]).format(dayMonthFormat()),
            },
          },
          y: {
            // a follower line from zero would be flat
            beginAtZero: line === 'views',
            grid: { color: '#dadee6' },
            border: { display: false },
            ticks: { color: text, maxTicksLimit: 5, precision: 0 },
          },
          posts: {
            position: 'right',
            beginAtZero: true,
            suggestedMax: 4,
            grid: { display: false },
            border: { display: false },
            ticks: { color: text, maxTicksLimit: 5, precision: 0 },
          },
        },
        plugins: {
          legend: {
            align: 'start',
            labels: { color: text, boxWidth: 12, boxHeight: 12 },
          },
          tooltip: {
            backgroundColor: '#ffffff',
            titleColor: '#0c1018',
            bodyColor: text,
            borderColor: '#dadee6',
            borderWidth: 1,
            callbacks: {
              title: (items) =>
                dayjs(series.days[items[0]?.dataIndex]).format(
                  dayMonthYearFormat()
                ),
            },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [series, line, postsName, lineName]);

  return <canvas ref={ref} />;
};

export const OverviewChart: FC<{
  series: Series;
  channels: number;
  // one channel's own page already charts its views
  followersOnly?: boolean;
}> = ({ series, channels, followersOnly }) => {
  const t = useT();
  const [line, setLine] = useState<'followers' | 'views'>('followers');
  const names = {
    followers: t('analytics_followers', 'Followers'),
    views: t('analytics_views', 'Views'),
  };
  const empty = !series[line].some((value) => value !== null);

  return (
    <Card className="flex flex-col gap-[12px] p-[16px] mobile:p-[12px]">
      <div className="flex items-center justify-between gap-[12px] mobile:flex-col mobile:items-stretch">
        <h3 className="text-[15px] font-[600]">
          {t('analytics_posts_by_day', 'Posts by day')}
        </h3>
        {!followersOnly && (
          <Segmented
            options={[
              { key: 'followers', value: names.followers },
              { key: 'views', value: names.views },
            ]}
            selected={line}
            onSelect={setLine}
          />
        )}
      </div>
      <div className="h-[280px] mobile:h-[220px] relative">
        <Canvas
          series={series}
          line={line}
          postsName={t('analytics_posts', 'Posts')}
          lineName={names[line]}
        />
      </div>
      <p className="text-[12px] text-textItemBlur">
        {line === 'views'
          ? empty
            ? t(
                'analytics_no_daily_views',
                'No platform reports views by day for this period.'
              )
            : t(
                'analytics_views_note',
                'Only the platforms that report views by day are counted.'
              )
          : !series.followersSince
          ? t(
              'analytics_no_history',
              'Follower history starts after the first daily count. Earlier days are not filled in.'
            )
          : t(
              'analytics_history_since',
              'Follower history starts on {{date}}. Counted channels: {{used}} of {{total}}.',
              {
                date: dayjs(series.followersSince).format(dayMonthYearFormat()),
                used: series.followerChannels,
                total: channels,
              }
            )}
      </p>
    </Card>
  );
};
