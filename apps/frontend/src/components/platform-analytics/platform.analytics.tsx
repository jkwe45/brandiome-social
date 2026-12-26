'use client';

import useSWR from 'swr';
import { useCallback, useMemo, useState } from 'react';
import { orderBy, uniqBy } from 'lodash';
import clsx from 'clsx';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import {
  isBrandMark,
  PlatformIcon,
} from '@gitroom/frontend/components/ui/platform.icon.component';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { RenderAnalytics } from '@gitroom/frontend/components/platform-analytics/render.analytics';
import {
  dayMonthFormat,
  dayMonthYearFormat,
} from '@gitroom/frontend/components/layout/dayjs.locale';
import dayjs from 'dayjs';
import { useOverview } from '@gitroom/frontend/components/platform-analytics/overview.hooks';
import {
  AllChannels,
  ChannelHistory,
} from '@gitroom/frontend/components/platform-analytics/overview';
import {
  Segmented,
  usePeriodLabel,
} from '@gitroom/frontend/components/platform-analytics/analytics.periods';
import { Button } from '@gitroom/react/form/button';
import { useRouter } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import useCookie from 'react-use-cookie';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import {
  suggestedFeatures,
  useReconnectSuggested,
} from '@gitroom/frontend/components/launches/reconnect.suggested';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';
import { NoChannelsForYou } from '@gitroom/frontend/components/client-access/access.notice';
import { ReportButton } from '@gitroom/frontend/components/reports/report.button';

// Every provider with channel analytics, for the empty state
const useAnalyticsProviders = (enabled: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await (await fetch('/integrations')).json()).social.filter(
      (p: any) => p.analyticsDays?.length
    );
  }, []);
  return useSWR(enabled ? 'analytics-providers' : null, load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    fallbackData: [],
  });
};

export const PlatformAnalytics = () => {
  const fetch = useFetch();
  const t = useT();
  const router = useRouter();
  const limited = useLimited();

  // no channel chosen: the overview of all of them
  const [currentId, setCurrentId] = useState<string>();
  const [key, setKey] = useState(30);
  const periodLabel = usePeriodLabel();
  const [refresh, setRefresh] = useState(false);
  const [collapseMenu, setCollapseMenu] = useCookie('collapseMenu', '0');
  const reconnectSuggested = useReconnectSuggested('analytics');
  const load = useCallback(async () => {
    return (
      await (await fetch('/integrations/list')).json()
    ).integrations.filter((f: any) => f.type === 'social');
  }, []);
  const { data, isLoading } = useSWR('analytics-list', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    fallbackData: [],
  });
  const sortedIntegrations = useMemo(() => {
    return orderBy(
      data,
      ['type', 'disabled', 'identifier'],
      ['desc', 'asc', 'asc']
    );
  }, [data]);
  const { data: analyticsProviders } = useAnalyticsProviders(
    !limited && !isLoading && !sortedIntegrations.length
  );
  const currentIntegration = useMemo(
    () =>
      sortedIntegrations.find((integration) => integration.id === currentId),
    [currentId, sortedIntegrations]
  );
  // The ranges come from the provider (analyticsDays); the overview and a
  // channel without platform statistics offer all three
  const options = useMemo(() => {
    const own = (currentIntegration?.analyticsDays as number[]) || [];
    return (own.length ? own : [7, 30, 90]).map((days) => ({
      key: days,
      value: periodLabel(days),
    }));
  }, [currentIntegration, periodLabel]);
  const keys = options.find((p) => p.key === key) ? key : options[0].key;
  const { data: overview, error: overviewError } = useOverview(keys);

  if (isLoading) {
    return (
      <div className="bg-newBgColorInner p-[20px] flex flex-1 flex-col gap-[15px] transition-all items-center justify-center">
        <LoadingComponent />
      </div>
    );
  }
  if (limited && !sortedIntegrations.length) {
    return <NoChannelsForYou />;
  }

  if (!sortedIntegrations.length && !isLoading) {
    return (
      <div className="bg-newBgColorInner p-[20px] flex flex-col gap-[15px] transition-all flex-1 justify-center items-center text-center">
        <div>
          <img src="/peoplemarketplace.svg" />
        </div>
        <div className="text-[48px] mobile:text-[22px]">
          {t('can_t_show_analytics_yet', "Can't show analytics yet")}
          <br />
          {t(
            'you_have_to_add_social_media_channels',
            'You have to add Social Media channels'
          )}
        </div>
        {!!analyticsProviders.length && (
          <div className="text-[20px]">
            {t('supported', 'Supported:')}
            {uniqBy(
              analyticsProviders.map((p: any) => p.name),
              (p: string) => p.toLowerCase()
            ).join(', ')}
          </div>
        )}
        <Button onClick={() => router.push('/launches')}>
          {t(
            'go_to_the_calendar_to_add_channels',
            'Go to the calendar to add channels'
          )}
        </Button>
      </div>
    );
  }
  return (
    <>
      <div
        className={clsx(
          'bg-newBgColorInner p-[20px] mobile:p-[12px] flex flex-col gap-[15px] transition-all mobile:w-full min-h-0 mobile:shrink-0',
          collapseMenu === '1' ? 'group sidebar w-[100px]' : 'w-[260px]'
        )}
      >
        <div className="flex gap-[12px] flex-col flex-1 min-h-0">
          <div className="flex items-center mobile:hidden">
            <h2 className="group-[.sidebar]:hidden flex-1 text-[20px] font-[500]">
              {t('channels')}
            </h2>
            <div
              onClick={() => setCollapseMenu(collapseMenu === '1' ? '0' : '1')}
              className="group-[.sidebar]:rotate-[180deg] group-[.sidebar]:mx-auto text-btnText bg-btnSimple rounded-[6px] w-[24px] h-[24px] flex items-center justify-center cursor-pointer select-none"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="7"
                height="13"
                viewBox="0 0 7 13"
                fill="none"
              >
                <path
                  d="M6 11.5L1 6.5L6 1.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>
          <div className="flex gap-[15px] mobile:gap-[12px] flex-col mobile:flex-row overflow-y-auto min-h-0 mobile:overflow-x-auto mobile:ps-[12px] mobile:pt-[6px] mobile:pb-[6px] scrollbar scrollbar-thumb-fifth scrollbar-track-newBgColor">
            <button
              type="button"
              onClick={() => setCurrentId(undefined)}
              aria-pressed={!currentIntegration}
              className={clsx(
                'flex gap-[12px] items-center p-[6px] rounded-[12px] mobile:shrink-0 text-start',
                !currentIntegration
                  ? 'bg-boxFocused text-textItemFocused'
                  : 'hover:bg-boxHover'
              )}
            >
              <span className="w-[36px] h-[36px] shrink-0 rounded-full border-2 border-current flex items-center justify-center">
                <span className="w-[14px] h-[14px] rounded-full border-2 border-current" />
              </span>
              <span className="flex-1 whitespace-nowrap group-[.sidebar]:hidden mobile:hidden">
                {t('analytics_all_channels', 'All channels')}
              </span>
            </button>
            {sortedIntegrations.map((integration) => (
              <div
                key={integration.id}
                onClick={() => {
                  setRefresh(true);
                  setTimeout(() => {
                    setRefresh(false);
                  }, 10);
                  setCurrentId(integration.id);
                }}
                data-tooltip-id="tooltip"
                data-tooltip-content={integration.name}
                className={clsx(
                  'flex gap-[12px] items-center group/profile justify-center p-[6px] rounded-[12px] mobile:shrink-0',
                  currentId === integration.id
                    ? 'bg-boxFocused text-textItemFocused'
                    : 'cursor-pointer hover:bg-boxHover'
                )}
              >
                {/* a brand mark can't be dimmed with its row: the avatar and
                    the name are instead (see isBrandMark) */}
                <div
                  className={clsx(
                    'relative rounded-full flex justify-center items-center gap-[6px]',
                    isBrandMark(integration.identifier)
                      ? 'isolate'
                      : integration.disabled && 'opacity-50'
                  )}
                >
                  {(integration.inBetweenSteps ||
                    integration.refreshNeeded) && (
                    <div className="absolute start-0 top-0 w-[39px] h-[46px] cursor-pointer">
                      <div className="bg-red-500 w-[15px] h-[15px] rounded-full -start-[7px] top-[5px] absolute z-[200] text-[10px] flex justify-center items-center">
                        !
                      </div>
                      <div className="bg-primary/60 w-[39px] h-[46px] start-0 top-0 absolute rounded-full z-[199]" />
                    </div>
                  )}
                  {!!suggestedFeatures('analytics', integration).length && (
                    <div
                      className="bg-amber-600 text-white font-bold w-[15px] h-[15px] rounded-full -start-[7px] top-[5px] absolute z-[200] text-[10px] flex justify-center items-center cursor-pointer"
                      data-tooltip-id="tooltip"
                      data-tooltip-content={t(
                        'reconnect_suggested',
                        'Reconnect suggested, click to see why.'
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        reconnectSuggested(integration)();
                      }}
                    >
                      ↻
                    </div>
                  )}
                  <ImageWithFallback
                    fallbackSrc={`/icons/platforms/${integration.identifier}.png`}
                    src={integration.picture}
                    className={clsx(
                      'rounded-[8px]',
                      isBrandMark(integration.identifier) &&
                        integration.disabled &&
                        'opacity-50'
                    )}
                    alt={integration.identifier}
                    width={36}
                    height={36}
                  />
                  {/* a brand mark stays above the reconnect overlay (z-[199]),
                      the wrapper is isolated so it stays under the tooltips,
                      it hangs a little off the corner to hide less of the
                      picture, and in a faded row it only shows with the hover */}
                  <PlatformIcon
                    identifier={integration.identifier}
                    size={18.41}
                    inactive={integration.disabled}
                    className="absolute bottom-[5px] -end-[5px]"
                    iconClassName="z-10 rounded-[8px] border border-fifth"
                    markClassName={clsx(
                      'z-[201] -mb-[5px] -me-[3px]',
                      currentId === integration.id
                        ? 'bg-boxFocused'
                        : 'bg-newBgColorInner group-hover/profile:bg-boxHover'
                    )}
                  />
                </div>
                <div
                  className={clsx(
                    'flex-1 whitespace-nowrap text-ellipsis overflow-hidden group-[.sidebar]:hidden mobile:hidden',
                    integration.disabled && 'opacity-50'
                  )}
                >
                  {integration.name}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* the page does not scroll as a whole: the channels and the numbers each
          scroll on their own */}
      <div
        data-fill-screen
        className="bg-newBgColorInner flex-1 min-w-0 min-h-0 overflow-y-auto flex-col flex p-[20px] mobile:p-[12px] gap-[14px] [&>*]:shrink-0"
      >
        <div className="flex items-center justify-between gap-[12px] mobile:flex-col mobile:items-stretch">
          <div className="flex flex-col min-w-0">
            <div className="text-[18px] font-[600] truncate">
              {currentIntegration?.name ||
                t('analytics_all_channels', 'All channels')}
            </div>
            <div className="text-[13px] text-textItemBlur">
              {dayjs().subtract(keys, 'day').format(dayMonthFormat())} -{' '}
              {dayjs().format(dayMonthYearFormat())}
            </div>
          </div>
          <div className="flex items-center gap-[8px] mobile:flex-col mobile:items-stretch">
            <ReportButton channelId={currentIntegration?.id} period={keys} />
            <Segmented options={options} selected={keys} onSelect={setKey} />
          </div>
        </div>
        {!!currentIntegration?.analyticsDays?.length &&
          !currentIntegration.refreshNeeded &&
          !refresh && (
            <RenderAnalytics integration={currentIntegration} date={keys} />
          )}
        {overviewError ? (
          <p className="text-[14px] text-[#b42318]">
            {t('analytics_overview_failed', 'Could not load the analytics')}
          </p>
        ) : !overview ? (
          <LoadingComponent />
        ) : currentIntegration ? (
          <ChannelHistory
            overview={overview}
            days={keys}
            id={currentIntegration.id}
          />
        ) : (
          <AllChannels overview={overview} days={keys} onOpen={setCurrentId} />
        )}
      </div>
    </>
  );
};
