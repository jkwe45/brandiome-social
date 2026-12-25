'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import type { PayCurrency } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

const SIGNS: Record<PayCurrency, string> = { rub: '₽', usd: '$' };

export const CurrencySwitch: FC<{
  currencies: PayCurrency[];
  currency: PayCurrency;
  onChange: (currency: PayCurrency) => void;
}> = ({ currencies, currency, onChange }) => {
  const t = useT();
  return (
    <div
      role="group"
      aria-label={t('billing_currency', 'Currency')}
      className="flex p-[4px] border border-newTableBorder rounded-[8px] text-[14px] font-[500] select-none"
    >
      {currencies.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={item === currency}
          onClick={() => onChange(item)}
          className={clsx(
            'h-[34px] min-w-[44px] px-[12px] rounded-[6px] flex items-center justify-center mobile:flex-1 font-[system-ui]',
            item === currency
              ? 'bg-boxFocused text-textItemFocused'
              : 'cursor-pointer'
          )}
        >
          {SIGNS[item]}
        </button>
      ))}
    </div>
  );
};
