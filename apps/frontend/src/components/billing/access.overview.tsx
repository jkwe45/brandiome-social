'use client';

import { FC, useCallback } from 'react';
import useSWR from 'swr';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { isOpenEnded } from '@gitroom/frontend/components/billing/open.ended';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
import type { PayCurrency } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import type { PricingInnerInterface } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';

export interface BillingOverview {
  billing: boolean;
  paymentsAvailable?: boolean;
  prodamus?: { available: boolean; currencies: PayCurrency[] };
  limits?: {
    plan: string;
    channels: number;
    postsPerMonth: number | null;
    aiImages: number;
    xPosts: number;
  };
  usage?: {
    channels: number;
    posts: number;
    aiImages: number;
    xPosts: number;
  };
  period?: { from: string; to: string };
  access?: { expiresAt: string | null } | null;
  assignedPlan?: { plan: string; expiresAt: string } | null;
  plans?: (Omit<PricingInnerInterface, 'posts_per_month'> & {
    tier: string;
    posts_per_month: number | null;
  })[];
}

export const useBillingOverview = () => {
  const fetch = useFetch();
  const load = useCallback(async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error('Failed to load the plan usage');
    }
    return (await response.json()) as BillingOverview;
  }, []);
  return useSWR('/billing/overview', load);
};

export const date = (value: string) => dayjs(value).format('D MMM YYYY');

export const AccessOverview: FC<{ overview: BillingOverview }> = ({
  overview,
}) => {
  const t = useT();
  const { aiEnabled, xHidden } = useVariables();
  const { limits, usage, period, access, assignedPlan } = overview;
  if (!limits || !usage || !period) {
    return null;
  }

  const unlimited = t('billing_unlimited', 'Unlimited');
  const rows = [
    {
      key: 'channels',
      label: t('usage_channels', 'Channels'),
      used: usage.channels,
      max: limits.channels,
    },
    {
      key: 'posts',
      label: t('usage_posts', 'Posts this month'),
      used: usage.posts,
      max: limits.postsPerMonth,
    },
    {
      key: 'x',
      label: t('usage_x_posts', 'X posts this month'),
      used: usage.xPosts,
      max: limits.xPosts,
    },
    {
      key: 'images',
      label: t('usage_ai_images', 'AI images this month'),
      used: usage.aiImages,
      max: limits.aiImages,
    },
  ].filter(
    (row) => (row.key !== 'x' || !xHidden) && (row.key !== 'images' || aiEnabled)
  );

  return (
    <div className="flex flex-col gap-[12px]">
      {!!access && (
        <div className="rounded-[16px] border border-[#3a36f0]/40 bg-[#3a36f0]/10 px-[16px] py-[12px] text-[14px] font-[500]">
          {access.expiresAt && !isOpenEnded(access.expiresAt)
            ? t('access_provided_until', 'Access provided by {{brand}} until {{date}}', {
                brand: BRAND_NAME,
                date: date(access.expiresAt),
              })
            : t('access_provided', 'Access provided by {{brand}}', {
                brand: BRAND_NAME,
              })}
        </div>
      )}
      {!!assignedPlan && (
        <div className="rounded-[16px] border border-newTableBorder bg-newBgColorInner px-[16px] py-[12px] text-[14px]">
          {isOpenEnded(assignedPlan.expiresAt)
            ? t('plan_active_without_end', 'Your plan has no end date')
            : t('plan_active_until', 'Your plan is active until {{date}}', {
                date: date(assignedPlan.expiresAt),
              })}
        </div>
      )}
      <div className="grid grid-cols-4 tablet:grid-cols-2 gap-[12px]">
        {rows.map((row) => {
          const full = row.max !== null && row.max > 0 && row.used >= row.max;
          return (
            <div
              key={row.key}
              className="min-w-0 flex flex-col gap-[4px] rounded-[16px] border border-newTableBorder bg-newBgColorInner px-[16px] py-[12px]"
            >
              <div className="text-[12px] text-textItemBlur break-words">
                {row.label}
              </div>
              <div className="text-[18px] font-[600] break-words">
                <span className={full ? 'text-red-600' : ''}>{row.used}</span>
                <span className="text-[14px] font-[400] text-textItemBlur">
                  {' / '}
                  {row.max === null ? unlimited : row.max}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-[12px] text-textItemBlur">
        {t('usage_resets_on', 'Monthly counters start again on {{date}}', {
          date: date(period.to),
        })}
      </div>
    </div>
  );
};
