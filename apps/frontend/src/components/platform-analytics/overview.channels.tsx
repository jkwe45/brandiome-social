import { FC, useState } from 'react';
import clsx from 'clsx';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import {
  channelRows,
  ChannelResults,
  OverviewChannel,
  SortKey,
  sortRows,
} from '@gitroom/frontend/components/platform-analytics/overview.data';
import { Card } from '@gitroom/frontend/components/platform-analytics/analytics.periods';
import {
  formatCount,
  formatRate,
} from '@gitroom/frontend/components/platform-analytics/overview.tiles';

export const SortHeader: FC<{
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
  className?: string;
}> = ({ label, active, dir, onClick, className }) => (
  <th
    scope="col"
    aria-sort={
      active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined
    }
    className={clsx('px-[12px] py-[10px] font-[500]', className)}
  >
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'whitespace-nowrap',
        active ? 'text-textItemFocused' : 'text-textItemBlur'
      )}
    >
      {label}
      {active && (dir === 'asc' ? ' ↑' : ' ↓')}
    </button>
  </th>
);

export const useStatusText = () => {
  const t = useT();
  return (status?: string) =>
    ({
      reconnect: t('analytics_status_reconnect', 'Needs reconnecting'),
      error: t('analytics_status_error', 'Could not load from the platform'),
      disabled: t('analytics_status_disabled', 'Channel is turned off'),
      unsupported: t(
        'analytics_status_unsupported',
        'The platform gives no channel statistics'
      ),
      range: t('analytics_status_range', 'Not available for this period'),
      empty: t('analytics_status_empty', 'The platform returned no data'),
    }[status || '']);
};

export const ChannelTable: FC<{
  channels: OverviewChannel[];
  results: ChannelResults;
  onOpen: (id: string) => void;
  onReconnect: (channel: OverviewChannel) => void;
}> = ({ channels, results, onOpen, onReconnect }) => {
  const t = useT();
  const statusText = useStatusText();
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'views',
    dir: 'desc',
  });
  const rows = sortRows(channelRows(channels, results), sort.key, sort.dir);
  const columns: Array<[SortKey, string]> = [
    ['posts', t('analytics_posts', 'Posts')],
    ['views', t('analytics_views', 'Views')],
    ['reactions', t('analytics_reactions', 'Reactions')],
    ['comments', t('analytics_comments', 'Comments')],
    ['engagement', t('analytics_engagement', 'Engagement')],
    ['followers', t('analytics_followers', 'Followers')],
  ];
  const choose = (key: SortKey) =>
    setSort((current) => ({
      key,
      dir: current.key === key && current.dir === 'desc' ? 'asc' : 'desc',
    }));

  return (
    <Card className="overflow-hidden">
      <h3 className="p-[16px] pb-[8px] text-[15px] font-[600]">
        {t('channels', 'Channels')}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-newTableBorder text-[13px]">
              <SortHeader
                label={t('analytics_channel', 'Channel')}
                active={sort.key === 'name'}
                dir={sort.dir}
                onClick={() => choose('name')}
                className="text-start sticky start-0 bg-newBgColorInner"
              />
              {columns.map(([key, label]) => (
                <SortHeader
                  key={key}
                  label={label}
                  active={sort.key === key}
                  dir={sort.dir}
                  onClick={() => choose(key)}
                  className="text-end"
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const result = results[row.id];
              const status = row.channel.needsReconnect
                ? 'reconnect'
                : result?.status;
              return (
                <tr
                  key={row.id}
                  onClick={() => onOpen(row.id)}
                  className="border-b border-newTableBorder last:border-0 cursor-pointer hover:bg-boxHover group"
                >
                  <td className="px-[12px] py-[10px] sticky start-0 bg-newBgColorInner group-hover:bg-boxHover">
                    <div className="flex items-center gap-[10px] max-w-[260px] mobile:max-w-[150px]">
                      <div className="relative shrink-0">
                        <ImageWithFallback
                          fallbackSrc={`/icons/platforms/${row.channel.identifier}.png`}
                          src={row.channel.picture || '/no-picture.jpg'}
                          className="rounded-[8px]"
                          alt=""
                          width={32}
                          height={32}
                        />
                        <PlatformIcon
                          identifier={row.channel.identifier}
                          size={16}
                          className="absolute -bottom-[3px] -end-[5px]"
                          iconClassName="rounded-[6px]"
                        />
                      </div>
                      <div className="min-w-0">
                        <button
                          type="button"
                          className="block max-w-full truncate font-[500] text-start"
                        >
                          {row.name}
                        </button>
                        {status && status !== 'ok' && (
                          <div
                            className={clsx(
                              'text-[12px]',
                              status === 'reconnect' || status === 'error'
                                ? 'text-[#b42318]'
                                : 'text-textItemBlur'
                            )}
                          >
                            {statusText(status)}
                          </div>
                        )}
                        {status === 'reconnect' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onReconnect(row.channel);
                            }}
                            className="text-[12px] font-[600] text-textItemFocused underline"
                          >
                            {t('reconnect_channel', 'Reconnect channel')}
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                  {columns.map(([key]) => (
                    <td
                      key={key}
                      className="px-[12px] py-[10px] text-end tabular-nums whitespace-nowrap"
                    >
                      {!result && !['posts', 'followers'].includes(key) ? (
                        <span className="inline-block w-[32px] h-[12px] rounded-[4px] bg-newBgLineColor animate-pulse" />
                      ) : key === 'engagement' ? (
                        <>
                          {formatRate(row.engagement)}
                          {row.lowData && (
                            <div className="text-[11px] text-textItemBlur">
                              {t('analytics_low_data', 'too little data')}
                            </div>
                          )}
                        </>
                      ) : (
                        formatCount(row[key as 'posts'])
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
};
