'use client';
import { FC, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import Link from 'next/link';

export const MenuItem: FC<{ label: string; shortLabel?: string; icon: ReactNode; path: string; onClick?: () => void }> = ({
  label,
  shortLabel,
  icon,
  path,
  onClick,
}) => {
  const currentPath = usePathname();
  // an item that opens a modal has no page to be on
  const isActive = !!path && currentPath.indexOf(path) === 0;

  const className = clsx(
    'group w-full min-w-0 shrink-0 flex items-center gap-[12px] h-[42px] px-[12px] rounded-[12px] text-[14px] transition-colors hover:text-textItemFocused hover:bg-boxFocused',
    'compact:flex-col compact:justify-center compact:gap-[3px] compact:h-[52px] compact:px-[2px] compact:text-[10px]',
    isActive
      ? 'text-textItemFocused bg-boxFocused font-[600]'
      : 'text-textItemBlur font-[500]'
  );

  const inner = (
    <>
      <div className="w-[22px] h-[22px] shrink-0 flex items-center justify-center">
        {icon}
      </div>
      {/* one line, a long label (a translation) ends with … rather than
          widening the menu, the full name is in the title */}
      <div className="min-w-0 truncate leading-[1.3] compact:w-full compact:text-center">
        {shortLabel ? (
          <>
            <span className="compact:hidden">{label}</span>
            <span className="hidden compact:inline">{shortLabel}</span>
          </>
        ) : (
          label
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button onClick={onClick} title={label} className={className}>
        {inner}
      </button>
    );
  }

  return (
    <Link
      prefetch={true}
      href={path}
      title={label}
      {...path.indexOf('http') === 0 && { target: '_blank' }}
      className={className}
    >
      {inner}
    </Link>
  );
};
