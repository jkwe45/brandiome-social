'use client';

import { useCallback } from 'react';
import useSWR, { SWRConfiguration } from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

export interface PaymentOrderView {
  id: string;
  plan: string;
  period: 'MONTHLY' | 'YEARLY';
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'REVIEW';
  createdAt: string;
  paidAt: string | null;
  coversUntil: string | null;
  receiptUrl: string | null;
}

interface Orders {
  order: PaymentOrderView | null;
  orders: PaymentOrderView[];
}

export const usePaymentOrders = (
  id?: string | null,
  config?: SWRConfiguration<Orders>
) => {
  const fetch = useFetch();
  const load = useCallback(async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error('Failed to load the payments');
    }
    return (await response.json()) as Orders;
  }, []);
  return useSWR<Orders>(
    `/billing/prodamus/orders${id ? `?id=${encodeURIComponent(id)}` : ''}`,
    load,
    config
  );
};
