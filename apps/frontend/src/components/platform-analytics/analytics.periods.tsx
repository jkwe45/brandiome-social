import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const usePeriodLabel = () => {
  const t = useT();
  return (days: number) =>
    ({
      7: t('7_days', '7 Days'),
      30: t('30_days', '30 Days'),
      90: t('90_days', '90 Days'),
    }[days]);
};

export const Segmented: FC<{
  options: Array<{ key: string | number; value?: string }>;
  selected: string | number;
  onSelect: (key: any) => void;
}> = ({ options, selected, onSelect }) => (
  <div className="flex p-[4px] border border-newTableBorder rounded-full text-[14px] font-[500] bg-newBgColorInner">
    {options.map((option) => (
      <button
        type="button"
        key={option.key}
        aria-pressed={selected === option.key}
        onClick={() => onSelect(option.key)}
        className={clsx(
          'py-[6px] px-[14px] min-w-[80px] rounded-full mobile:flex-1 mobile:min-w-0',
          selected === option.key
            ? 'text-textItemFocused bg-boxFocused'
            : 'text-textItemBlur'
        )}
      >
        {option.value}
      </button>
    ))}
  </div>
);

export const Card: FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <div
    className={clsx(
      'bg-newBgColorInner border border-newTableBorder rounded-[16px] min-w-0',
      className
    )}
  >
    {children}
  </div>
);
