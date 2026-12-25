'use client';

import { FC, useCallback } from 'react';
import clsx from 'clsx';
export const Slider: FC<{
  value: 'on' | 'off';
  fill?: boolean;
  // what is turned on and off, for screen readers
  label?: string;
  onChange: (value: 'on' | 'off') => void;
}> = (props) => {
  const { value, onChange, label } = props;
  const change = useCallback(() => {
    onChange(value === 'on' ? 'off' : 'on');
  }, [value]);
  return (
    <div
      role="switch"
      aria-checked={value === 'on'}
      aria-label={label}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          change();
        }
      }}
      className={clsx(
        'w-[52px] h-[32px] shrink-0 p-[4px] rounded-[100px] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-btnPrimary',
        value === 'on' ? 'bg-btnPrimary' : 'bg-[#8a92a3]'
      )}
      onClick={change}
    >
      <div className="w-full h-full relative rounded-[100px]">
        <div
          className={clsx(
            'absolute top-0 w-[24px] h-[24px] rounded-full bg-white transition-all',
            value === 'on' ? 'left-[100%] -translate-x-[100%]' : 'left-0'
          )}
        />
      </div>
    </div>
  );
};
