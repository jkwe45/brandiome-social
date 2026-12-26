'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  ApprovalStatus,
  statusLabel,
} from '@gitroom/frontend/components/approvals/approval.utils';

export const ApprovalBadge: FC<{
  status?: ApprovalStatus | null;
  className?: string;
}> = ({ status, className }) => {
  const t = useT();
  const label = statusLabel(status);
  if (!label) {
    return null;
  }
  const text = t(label.key, label.fallback);
  return (
    <span
      title={text}
      className={clsx(
        'inline-block max-w-full truncate rounded-[6px] px-[6px] text-[11px] leading-[18px] font-[500] text-white',
        label.className,
        className
      )}
    >
      {text}
    </span>
  );
};
