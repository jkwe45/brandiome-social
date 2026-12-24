'use client';

import { FC, useCallback, useState } from 'react';
import { useSWRConfig } from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import {
  InboxSettings,
  useInboxSettings,
} from '@gitroom/frontend/components/inbox/use.inbox';

const Form: FC<{ settings: InboxSettings; close: () => void }> = ({
  settings,
  close,
}) => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const user = useUser();
  const { mutate } = useSWRConfig();
  const [brandVoice, setBrandVoice] = useState(settings.brandVoice);
  const [saving, setSaving] = useState(false);
  // the server refuses the others too
  const readOnly = user?.role === 'USER';

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const response = await fetch('/inbox/settings', {
        method: 'POST',
        body: JSON.stringify({ brandVoice }),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      await mutate('/inbox/settings');
      toaster.show(t('settings_updated', 'Settings updated'), 'success');
      close();
    } catch (err) {
      toaster.show(
        t('inbox_settings_failed', 'Could not save the settings'),
        'warning'
      );
    } finally {
      setSaving(false);
    }
  }, [brandVoice, close]);

  return (
    <div className="flex flex-col gap-[16px]">
      <label className="flex flex-col gap-[6px]">
        <span className="text-[14px] font-[600]">
          {t('inbox_brand_voice', 'Brand voice for AI drafts')}
        </span>
        <span className="text-[12px] text-textItemBlur">
          {t(
            'inbox_brand_voice_help',
            'A few sentences about how you talk to people'
          )}
        </span>
        <textarea
          value={brandVoice}
          onChange={(event) => setBrandVoice(event.target.value)}
          rows={4}
          maxLength={500}
          disabled={readOnly}
          className="w-full rounded-[8px] border border-newTableBorder focus:border-newTextColor/60 bg-newBgColorInner px-[12px] py-[10px] text-[14px] outline-none resize-y"
        />
      </label>
      {readOnly ? (
        <div className="text-[12px] text-textItemBlur">
          {t('inbox_settings_admin', 'Only an administrator can change these')}
        </div>
      ) : (
        <Button
          onClick={save}
          loading={saving}
          disabled={saving}
          className="rounded-[8px] self-end"
        >
          {t('save', 'Save')}
        </Button>
      )}
    </div>
  );
};

export const InboxSettingsForm: FC<{ close: () => void }> = ({ close }) => {
  const { data } = useInboxSettings();
  return data ? <Form settings={data} close={close} /> : null;
};
