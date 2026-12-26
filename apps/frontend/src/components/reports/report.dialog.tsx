'use client';

import { FC, KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';
import { ReportForm } from '@gitroom/frontend/components/reports/report.form';
import { pill } from '@gitroom/frontend/components/reports/report.styles';
import { useReportOptions } from '@gitroom/frontend/components/reports/use.reports';

const Upgrade: FC<{ close: () => void }> = ({ close }) => {
  const t = useT();
  const router = useRouter();
  const limited = useLimited();
  return (
    <div className="flex flex-col gap-[15px] items-center text-center py-[24px]">
      <div className="text-[20px]">
        {t('report_needs_a_plan', 'PDF reports are part of the paid plans')}
      </div>
      {!limited && (
        <Button
          className={pill}
          onClick={() => {
            close();
            router.push('/billing');
          }}
        >
          {t('upgrade', 'Upgrade')}
        </Button>
      )}
    </div>
  );
};

export const ReportDialog: FC<{
  channelId?: string;
  period: number;
  close: () => void;
}> = ({ channelId, period, close }) => {
  const t = useT();
  const { data, error, mutate } = useReportOptions();

  // the modal ignores Escape while a form field has the focus
  const escape = (event: KeyboardEvent) => {
    if (
      event.key === 'Escape' &&
      (event.target as HTMLElement).matches('input, select, textarea')
    ) {
      close();
    }
  };

  return (
    <div className="w-full min-w-0" onKeyDown={escape}>
      {!data ? (
        error ? (
          <div role="alert" className="flex flex-col items-start gap-[8px]">
            <div className="text-[14px] text-red-700">
              {t('report_could_not_load', 'Could not load. Try again.')}
            </div>
            <Button secondary={true} className={pill} onClick={() => mutate()}>
              {t('report_retry', 'Try again')}
            </Button>
          </div>
        ) : (
          <LoadingComponent width={40} height={40} />
        )
      ) : data.available ? (
        <ReportForm options={data} channelId={channelId} period={period} />
      ) : (
        <Upgrade close={close} />
      )}
    </div>
  );
};
