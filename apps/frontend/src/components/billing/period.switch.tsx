'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const PeriodSwitch: FC<{
  yearly: boolean;
  onChange: (yearly: boolean) => void;
}> = ({ yearly, onChange }) => {
  const t = useT();
  const item = (active: boolean) =>
    clsx(
      'h-[34px] px-[16px] mobile:px-[8px] rounded-[6px] flex items-center justify-center gap-[8px] mobile:flex-1',
      active ? 'bg-boxFocused text-textItemFocused' : 'cursor-pointer'
    );

  return (
    <div className="flex p-[4px] border border-newTableBorder rounded-[8px] text-[14px] font-[500] select-none">
      <button type="button" onClick={() => onChange(false)} className={item(!yearly)}>
        {t('billing_monthly', 'Monthly')}
      </button>
      <button type="button" onClick={() => onChange(true)} className={item(yearly)}>
        {t('billing_yearly', 'Yearly')}
        <span className="bg-btnPrimary text-white text-[12px] px-[6px] rounded-[4px] whitespace-nowrap">
          {t('billing_2_months_free', '2 months free')}
        </span>
      </button>
    </div>
  );
};
