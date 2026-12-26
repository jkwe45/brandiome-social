'use client';

import { FC, useEffect, useId, useRef } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { control } from '@gitroom/frontend/components/reports/report.styles';
import {
  ReportOptions,
  ReportSelection,
  ReportTarget,
  channelLabel,
  clientsWithChannels,
} from '@gitroom/frontend/components/reports/report.utils';

// all channels, one client or one channel
export const ReportTargetPicker: FC<{
  options: ReportOptions;
  selection: ReportSelection;
  onChange: (selection: ReportSelection) => void;
}> = ({ options, selection, onChange }) => {
  const t = useT();
  const name = useId();
  const chosen = useRef<HTMLInputElement>(null);
  const clients = clientsWithChannels(options);
  const targets: { value: ReportTarget; label: string; empty?: boolean }[] = [
    { value: 'all', label: t('report_all_channels', 'All channels') },
    {
      value: 'client',
      label: t('report_one_client', 'One client'),
      empty: !clients.length,
    },
    {
      value: 'channel',
      label: t('report_one_channel', 'One channel'),
      empty: !options.channels.length,
    },
  ];

  // the dialog opens with the keyboard already in it
  useEffect(() => chosen.current?.focus(), []);

  return (
    <fieldset className="flex flex-col gap-[8px] min-w-0">
      <legend className="text-[14px] font-[600] mb-[4px]">
        {t('report_what_for', 'What the report is about')}
      </legend>
      {targets.map((target) => (
        <label
          key={target.value}
          className="flex items-center gap-[10px] min-h-[32px] cursor-pointer text-[14px]"
        >
          <input
            ref={selection.target === target.value ? chosen : undefined}
            type="radio"
            name={name}
            className="w-[18px] h-[18px] shrink-0 accent-[#3a36f0]"
            checked={selection.target === target.value}
            disabled={target.empty}
            onChange={() => onChange({ ...selection, target: target.value })}
          />
          <span className={target.empty ? 'opacity-50' : undefined}>
            {target.label}
          </span>
        </label>
      ))}
      {selection.target === 'client' && (
        <select
          aria-label={t('report_one_client', 'One client')}
          className={control}
          value={selection.clientId}
          onChange={(event) =>
            onChange({ ...selection, clientId: event.target.value })
          }
        >
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
      )}
      {selection.target === 'channel' && (
        <select
          aria-label={t('report_one_channel', 'One channel')}
          className={control}
          value={selection.channelId}
          onChange={(event) =>
            onChange({ ...selection, channelId: event.target.value })
          }
        >
          {options.channels.map((channel) => (
            <option key={channel.id} value={channel.id}>
              {channelLabel(channel, options.channels)}
            </option>
          ))}
        </select>
      )}
    </fieldset>
  );
};
