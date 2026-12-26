'use client';

import { FC, useCallback } from 'react';
import copy from 'copy-to-clipboard';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const useCopyApprovalLink = () => {
  const toaster = useToaster();
  const t = useT();
  return useCallback(
    (url: string) => {
      if (copy(url)) {
        toaster.show(
          t('link_copied_to_clipboard', 'Link copied to clipboard'),
          'success'
        );
        return;
      }
      toaster.show(
        t(
          'approval_copy_failed',
          'Could not copy, select the link and copy it'
        ),
        'warning'
      );
    },
    [toaster, t]
  );
};

export const ApprovalLinkBox: FC<{ url: string }> = ({ url }) => {
  const t = useT();
  const copyLink = useCopyApprovalLink();
  return (
    <div className="flex gap-[8px] mobile:flex-col">
      <input
        readOnly
        value={url}
        aria-label={t('approval_link_address', 'Approval link')}
        onFocus={(event) => event.target.select()}
        className="flex-1 mobile:flex-none min-w-0 h-[40px] px-[12px] rounded-[12px] border border-newTableBorder bg-newBgColorInner text-[13px] font-mono outline-none focus:border-btnPrimary"
      />
      <Button onClick={() => copyLink(url)}>
        {t('approval_copy_link', 'Copy link')}
      </Button>
    </div>
  );
};
