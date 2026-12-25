'use client';

import { FC, useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import SafeImage from '@gitroom/react/helpers/safe.image';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const InboxAvatar: FC<{
  name: string;
  picture?: string;
  size: number;
}> = ({ name, picture, size }) => {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };

  return picture && !broken ? (
    <SafeImage
      alt=""
      src={picture}
      width={size}
      height={size}
      style={style}
      className="rounded-full shrink-0 object-cover"
      onError={() => setBroken(true)}
    />
  ) : (
    <span
      aria-hidden
      style={style}
      className="rounded-full shrink-0 flex items-center justify-center bg-boxFocused text-textItemFocused text-[13px] font-[600] uppercase"
    >
      {Array.from(name.replace(/^@/, ''))[0] || '?'}
    </span>
  );
};

// comments and captions are untrusted: rendered as text nodes only
export const InboxClamp: FC<{
  text: string;
  lines: 'line-clamp-3' | 'line-clamp-4';
  more: string;
  className?: string;
}> = ({ text, lines, more, className }) => {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element && !open) {
      setCut(element.scrollHeight > element.clientHeight + 1);
    }
  }, [text, open]);

  return (
    <div className="flex flex-col items-start gap-[2px]">
      <div
        ref={ref}
        className={clsx(
          'w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere]',
          !open && lines,
          className
        )}
      >
        {text}
      </div>
      {cut && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="text-[13px] text-textItemFocused hover:underline"
        >
          {open ? t('inbox_show_less', 'Show less') : more}
        </button>
      )}
    </div>
  );
};

const icon = (path: string, filled = false) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={path} />
  </svg>
);

export const CheckIcon = () => icon('M20 6 9 17l-5-5');
export const HeartIcon: FC<{ filled?: boolean }> = ({ filled }) =>
  icon(
    'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5.3 5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z',
    filled
  );
export const OutIcon = () => icon('M7 17 17 7M8 7h9v9');
export const RefreshIcon = () => icon('M21 12a9 9 0 1 1-2.6-6.4M21 3v5h-5');
export const GearIcon = () =>
  icon(
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 6a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7.5 19.8l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.3a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z'
  );
