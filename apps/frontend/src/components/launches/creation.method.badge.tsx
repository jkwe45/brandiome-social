'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

type CreationMethod = 'UNKNOWN' | 'WEB' | 'API' | 'MCP' | 'AUTOPOST' | 'CLI';

interface Props {
  creationMethod?: CreationMethod | string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  ringColor?: string;
}

export const CreationMethodBadge: FC<Props> = ({
  creationMethod,
  size = 'xs',
  className,
  ringColor,
}) => {
  const t = useT();
  if (!creationMethod || creationMethod === 'UNKNOWN') return null;
  const tooltip =
    creationMethod === 'AUTOPOST'
      ? t('ui_auto_posted', 'Auto-posted by system')
      : t('ui_created_via', 'Created via {{method}}', {
          method: creationMethod,
        });

  const sizeClasses =
    size === 'xs'
      ? 'h-[12px] px-[4px] text-[7px]'
      : size === 'md'
      ? 'h-[22px] px-[10px] text-[12px]'
      : 'h-[18px] px-[8px] text-[10px]';

  return (
    <div
      className={clsx(
        'inline-flex items-center justify-center rounded-full text-white font-bold uppercase tracking-wide leading-none cursor-default',
        sizeClasses,
        creationMethod === 'WEB' && 'bg-[#5a6272]',
        creationMethod === 'API' && 'bg-[#5a6272]',
        creationMethod === 'MCP' && 'bg-[#5a6272]',
        creationMethod === 'AUTOPOST' && 'bg-[#5a6272]',
        creationMethod === 'CLI' && 'bg-[#5a6272]',
        className
      )}
      style={ringColor ? { boxShadow: `0 0 0 2px ${ringColor}` } : undefined}
      data-tooltip-id="tooltip"
      data-tooltip-content={tooltip}
    >
      {creationMethod}
    </div>
  );
};
