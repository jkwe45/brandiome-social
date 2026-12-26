'use client';

import { FC, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  Segmented,
  usePeriodLabel,
} from '@gitroom/frontend/components/platform-analytics/analytics.periods';
import { ReportBranding } from '@gitroom/frontend/components/reports/report.branding';
import { downloadMessage } from '@gitroom/frontend/components/reports/report.messages';
import { pill } from '@gitroom/frontend/components/reports/report.styles';
import { ReportTargetPicker } from '@gitroom/frontend/components/reports/report.target';
import {
  PERIODS,
  ReportOptions,
  initialSelection,
  reportLanguage,
  reportPath,
  reportPeriod,
} from '@gitroom/frontend/components/reports/report.utils';
import { useBrandingForm } from '@gitroom/frontend/components/reports/use.branding.form';
import { useReportDownload } from '@gitroom/frontend/components/reports/use.report.download';

export const ReportForm: FC<{
  options: ReportOptions;
  channelId?: string;
  period: number;
}> = ({ options, channelId, period }) => {
  const t = useT();
  const { i18n } = useTranslation();
  const periodLabel = usePeriodLabel();
  const [selection, setSelection] = useState(() =>
    initialSelection(options, channelId)
  );
  const [days, setDays] = useState(() => reportPeriod(period));
  const [language, setLanguage] = useState(() =>
    reportLanguage(i18n.resolvedLanguage)
  );
  const branding = useBrandingForm();
  const { state, download, reset } = useReportDownload();
  const working = state.step === 'working';

  // the old error or "done" belongs to the old choice
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      reset();
    };

  const start = () =>
    download(reportPath(selection, days, language), branding.saveName);

  return (
    <div className="flex flex-col gap-[16px]">
      <fieldset disabled={working} className="flex flex-col gap-[16px] min-w-0">
        <ReportTargetPicker
          options={options}
          selection={selection}
          onChange={change(setSelection)}
        />
        <div className="flex flex-col gap-[6px]">
          <div className="text-[14px] font-[600]">
            {t('report_period', 'Period')}
          </div>
          <div
            role="group"
            aria-label={t('report_period', 'Period')}
            className="flex"
          >
            <div className="mobile:flex-1">
              <Segmented
                options={PERIODS.map((key) => ({
                  key,
                  value: periodLabel(key),
                }))}
                selected={days}
                onSelect={change(setDays)}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-[6px]">
          <div className="text-[14px] font-[600]">
            {t('report_language', 'Report language')}
          </div>
          <div
            role="group"
            aria-label={t('report_language', 'Report language')}
            className="flex"
          >
            <div className="mobile:flex-1">
              <Segmented
                options={[
                  { key: 'ru', value: 'Русский' },
                  { key: 'en', value: 'English' },
                ]}
                selected={language}
                onSelect={change(setLanguage)}
              />
            </div>
          </div>
        </div>
        <ReportBranding form={branding} />
      </fieldset>
      <div aria-live="polite" className="empty:hidden text-[14px]">
        {working && t('report_wait', 'This can take up to a minute')}
        {state.step === 'done' && t('report_done', 'The report is downloaded')}
        {state.step === 'failed' && (
          <span className="text-red-700">
            {t(...downloadMessage(state.kind))}
          </span>
        )}
      </div>
      <Button
        className={`${pill} !h-[44px]`}
        loading={working}
        disabled={working || !!branding.saving}
        aria-busy={working}
        aria-label={
          working ? t('report_making', 'Making the report') : undefined
        }
        onClick={start}
      >
        {state.step === 'failed'
          ? t('report_retry', 'Try again')
          : t('report_download', 'Download PDF')}
      </Button>
    </div>
  );
};
