'use client';

import { FC, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useSearchParams } from 'next/navigation';
import { useSWRConfig } from 'swr';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { date } from './access.overview';
import { awaitsPayment, statusView } from './prodamus.logic';
import { usePaymentOrders } from './prodamus.orders';
import { breakOutOfFrame } from './prodamus.widget';

const EVERY = 3000;
const FOR = 2 * 60 * 1000;

type Widget = 'open' | 'closed';

const Status: FC<{ id: string; widget?: Widget }> = ({ id, widget }) => {
  const t = useT();
  const { mutate } = useSWRConfig();
  const [late, setLate] = useState(false);

  // waits for as long as the window is open, the time starts when it closes
  useEffect(() => {
    if (widget === 'open') {
      return;
    }
    const timer = setTimeout(() => setLate(true), FOR);
    return () => clearTimeout(timer);
  }, [widget]);

  const { data } = usePaymentOrders(id, {
    // polling ends with the component
    refreshInterval: (latest) =>
      late || (latest && !awaitsPayment(latest.order?.status, widget))
        ? 0
        : EVERY,
  });
  const order = data?.order;

  useEffect(() => {
    if (order?.status && order.status !== 'PENDING') {
      mutate('/billing/overview');
      mutate('/billing/prodamus/orders');
    }
  }, [order?.status]);

  const view = statusView(order?.status, widget, late);
  const block = useRef<HTMLDivElement>(null);
  // the plans are below the block, the buyer may not see it from there
  useEffect(() => {
    if (widget === 'closed') {
      block.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [view, widget]);

  // an order of another organization, or none at all
  if ((data && !order) || view === 'hidden') {
    return null;
  }

  const text = () => {
    switch (view) {
      case 'paid':
        return t(
          'billing_order_paid',
          'Paid. Your plan is active until {{date}}',
          {
            date: date(order!.coversUntil!),
          }
        );
      case 'failed':
        return t('billing_order_failed', 'The payment did not go through');
      case 'review':
        return t('billing_order_review', 'We are checking the payment by hand');
      case 'closed':
        return t(
          'billing_order_closed',
          'If you have paid, the plan turns on within a minute'
        );
      case 'waiting':
        return t(
          'billing_order_waiting',
          'The payment is not confirmed yet. Refresh the page later'
        );
      default:
        return t('billing_order_checking', 'Checking the payment…');
    }
  };

  return (
    <div
      ref={block}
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
  // the payment window may come back to this address inside its own frame
  useEffect(() => {
    if (id) {
      breakOutOfFrame();
    }
  }, [id]);
  return id ? <Status key={id} id={id} /> : null;
};

// follows the order paid in the window over this page
export const WidgetStatus: FC<{ id: string; open: boolean }> = ({
  id,
  open,
}) => <Status key={id} id={id} widget={open ? 'open' : 'closed'} />;
