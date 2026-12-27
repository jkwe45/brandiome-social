'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { panelClass, useAdminData } from './access.fields';

interface Spent {
  costUsd: number;
  calls: number;
}

interface AiUsageSummary {
  limits: { dailyUsd: number; monthlyUsd: number };
  today: Spent;
  month: Spent;
  features: (Spent & { feature: string })[];
  organizations: (Spent & { organizationId: string; name: string })[];
}

const money = (value: number) => `$${value.toFixed(2)}`;

const Rows: FC<{
  title: string;
  rows: (Spent & { key: string; name: string })[];
}> = ({ title, rows }) => (
  <div className="flex flex-col gap-[4px] min-w-0">
    <div className="text-[13px] font-[600]">{title}</div>
    {rows.map((row) => (
      <div key={row.key} className="flex gap-[12px] text-[13px]">
        <div className="flex-1 break-all">{row.name}</div>
        <div className="tabular-nums">{row.calls}</div>
        <div className="tabular-nums w-[70px] text-end">
          {money(row.costUsd)}
        </div>
      </div>
    ))}
  </div>
);

// what the AI has cost, against the limits of the whole server
export const AiUsagePanel: FC = () => {
  const t = useT();
  const { aiEnabled } = useVariables();
  const { data } = useAdminData<AiUsageSummary>(
    aiEnabled ? '/admin/ai/usage' : null
  );

  if (!data) {
    return null;
  }

  return (
    <div className={panelClass}>
      <div className="text-[16px] font-[600]">
        {t('ai_usage_title', 'AI spending')}
      </div>
      <div className="text-[14px]">
        {t('ai_usage_today', 'Today: {{spent}} of {{limit}}', {
          spent: money(data.today.costUsd),
          limit: money(data.limits.dailyUsd),
        })}
        {' · '}
        {t('ai_usage_month', 'This month: {{spent}} of {{limit}}', {
          spent: money(data.month.costUsd),
          limit: money(data.limits.monthlyUsd),
        })}
      </div>
      {!!data.features.length && (
        <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[16px]">
          <Rows
            title={t('ai_usage_by_feature', 'By feature')}
            rows={data.features.map((row) => ({
              ...row,
              key: row.feature,
              name: row.feature,
            }))}
          />
          <Rows
            title={t('ai_usage_by_organization', 'By organization')}
            rows={data.organizations.map((row) => ({
              ...row,
              key: row.organizationId,
            }))}
          />
        </div>
      )}
    </div>
  );
};
