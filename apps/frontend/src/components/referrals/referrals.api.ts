'use client';

import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

export interface ReferralDashboard {
  link: string;
  disabled: boolean;
  percent: number;
  months: number;
  holdDays: number;
  maxRedeemMonths: number;
  // a month of a plan, in minor units
  prices: Record<string, Record<string, number>>;
  balances: { currency: string; pending: number; available: number }[];
  registrations: number;
  paying: number;
  invited: { date: string; paid: boolean }[];
  history: {
    date: string;
    kind: 'REWARD' | 'REFUND' | 'REDEMPTION';
    amount: number;
    currency: string;
    pending: boolean;
    plan: string | null;
    months: number | null;
  }[];
}

export const useReferralDashboard = () => {
  const fetch = useFetch();
  return useSWR<ReferralDashboard>('/referrals', async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Failed to load the referral programme');
    }
    return response.json();
  });
};

// minor units to "1 290 ₽" in the language of the page
export const formatMoney = (
  amount: number,
  currency: string,
  language?: string
) =>
  new Intl.NumberFormat(language, {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(amount / 100);
