'use client';

import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { date } from './access.overview';
import { formatSum } from './prodamus.logic';
import { PaymentOrderView, usePaymentOrders } from './prodamus.orders';

const COLUMNS =
  'grid grid-cols-[1.2fr_1fr_1fr_1fr_1.2fr_0.6fr] mobile:grid-cols-2 gap-x-[12px] gap-y-[4px] px-[16px] py-[12px]';

export const Sum: FC<{ minor: number; currency: string }> = ({
  minor,
  currency,
}) => {
  const { i18n } = useTranslation();
  const number = formatSum(minor, i18n.resolvedLanguage || 'en');
  return currency === 'rub' ? (
    <>
      {number} {/* the brand fonts have no rouble sign */}
      <span className="font-[system-ui]">₽</span>
    </>
  ) : (
    <>${number}</>
  );
};

const Row: FC<{ order: PaymentOrderView }> = ({ order }) => {
  const t = useT();
  const statuses: Record<PaymentOrderView['status'], string> = {
    PENDING: t('billing_order_checking', 'Checking the payment…'),
    PAID: t('billing_status_paid', 'Paid'),
    FAILED: t('billing_status_failed', 'Failed'),
    REVIEW: t('billing_status_review', 'Being checked'),
  };

  return (
    <div className={COLUMNS}>
      <div>{date(order.createdAt)}</div>
      <div className="mobile:text-end">{pricing[order.plan].name}</div>
      <div>
        {order.period === 'YEARLY'
          ? t('billing_one_year', '1 year')
          : t('billing_one_month', '1 month')}
      </div>
      <div className="mobile:text-end whitespace-nowrap">
        <Sum minor={order.amount} currency={order.currency} />
      </div>
      <div>{statuses[order.status]}</div>
      <div className="mobile:text-end">
        {!!order.receiptUrl && (
          <a
            href={order.receiptUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-btnPrimary underline"
          >
            {t('billing_receipt', 'Receipt')}
          </a>
        )}
      </div>
    </div>
  );
};

export const PaymentHistory: FC = () => {
  const t = useT();
  const { data } = usePaymentOrders();
  if (!data?.orders?.length) {
    return null;
  }

  return (
    <div className="flex flex-col gap-[8px] mt-[8px]">
      <div className="text-[16px] font-[600]">
        {t('billing_history', 'Billing History')}
      </div>
      <div className="rounded-[16px] border border-newTableBorder bg-newBgColorInner text-[14px]">
        <div
          className={`${COLUMNS} border-b border-newTableBorder text-[12px] text-textItemBlur mobile:!hidden`}
        >
          <div>{t('billing_history_date', 'Date')}</div>
          <div>{t('billing_history_plan', 'Plan')}</div>
          <div>{t('billing_history_period', 'Period')}</div>
          <div>{t('billing_history_sum', 'Sum')}</div>
          <div>{t('billing_history_status', 'Status')}</div>
          <div />
        </div>
        <div className="divide-y divide-newTableBorder">
          {data.orders.map((order) => (
            <Row key={order.id} order={order} />
          ))}
        </div>
      </div>
    </div>
  );
};
