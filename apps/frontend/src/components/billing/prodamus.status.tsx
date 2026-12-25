'use client';

import { FC, useEffect, useState } from 'react';
import clsx from 'clsx';
import { useSearchParams } from 'next/navigation';
import { useSWRConfig } from 'swr';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { date } from './access.overview';
import { usePaymentOrders } from './prodamus.orders';

const EVERY = 3000;
const FOR = 2 * 60 * 1000;

const Status: FC<{ id: string }> = ({ id }) => {
  const t = useT();
  const { mutate } = useSWRConfig();
  const [late, setLate] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setLate(true), FOR);
    return () => clearTimeout(timer);
  }, []);

  const { data } = usePaymentOrders(id, {
    // polling ends with the component
    refreshInterval: (latest) =>
      late || (latest && latest.order?.status !== 'PENDING') ? 0 : EVERY,
  });
  const order = data?.order;

  useEffect(() => {
    if (order?.status && order.status !== 'PENDING') {
      mutate('/billing/overview');
      mutate('/billing/prodamus/orders');
    }
  }, [order?.status]);

  // an order of another organization, or none at all
  if (data && !order) {
    return null;
  }

  const text = () => {
    switch (order?.status) {
      case 'PAID':
        return t(
          'billing_order_paid',
          'Paid. Your plan is active until {{date}}',
          {
            date: date(order.coversUntil!),
          }
        );
      case 'FAILED':
        return t('billing_order_failed', 'The payment did not go through');
      case 'REVIEW':
        return t('billing_order_review', 'We are checking the payment by hand');
      default:
        return late
          ? t(
              'billing_order_waiting',
              'The payment is not confirmed yet. Refresh the page later'
            )
          : t('billing_order_checking', 'Checking the payment…');
    }
  };

  return (
    <div
      role="status"
      className={clsx(
        'rounded-[16px] border px-[16px] py-[12px] text-[14px] font-[500]',
        order?.status === 'PAID'
          ? 'border-[#3a36f0]/40 bg-[#3a36f0]/10'
          : 'border-newTableBorder bg-newBgColorInner'
      )}
    >
      {text()}
    </div>
  );
};

// shown after the return from the payment page
export const PaymentStatus: FC = () => {
  const id = useSearchParams().get('order');
  return id ? <Status key={id} id={id} /> : null;
};
