'use client';

import { FC, useRef } from 'react';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { ReportDialog } from '@gitroom/frontend/components/reports/report.dialog';

export const ReportButton: FC<{ channelId?: string; period: number }> = ({
  channelId,
  period,
}) => {
  const t = useT();
  const modals = useModals();
  const button = useRef<HTMLButtonElement>(null);
  const title = t('report_button', 'PDF report');

  const open = () =>
    modals.openModal({
      title,
      withCloseButton: true,
      size: 'min(520px, 100%)',
      // back to where the keyboard was
      onClose: () => setTimeout(() => button.current?.focus()),
      children: (close) => (
        <ReportDialog channelId={channelId} period={period} close={close} />
      ),
    });

  return (
    <button
      ref={button}
      type="button"
      onClick={open}
      aria-haspopup="dialog"
      className="h-[42px] shrink-0 px-[16px] rounded-full border border-newTableBorder text-[13px] font-[600] whitespace-nowrap hover:border-[#3a36f0] hover:text-[#3a36f0]"
    >
      {title}
    </button>
  );
};
