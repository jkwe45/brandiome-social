'use client';

import { FC, useEffect, useState } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  emptyLimits,
  LimitsFields,
  panelClass,
  toLimits,
  useAdminAction,
  useAdminData,
} from './access.fields';

interface FreePlan {
  channels: number;
  postsPerMonth: number | null;
  aiImages: number;
  xPosts: number;
  teamMembers: boolean;
}

export const FreePlanPanel: FC<{ onChange: () => void }> = ({ onChange }) => {
  const t = useT();
  const action = useAdminAction();
  const { data, mutate } = useAdminData<FreePlan>('/admin/access/free-plan');
  const [form, setForm] = useState(emptyLimits);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) {
      setForm({
        ...emptyLimits,
        channels: String(data.channels),
        postsPerMonth:
          data.postsPerMonth === null ? '' : String(data.postsPerMonth),
        aiImages: String(data.aiImages),
        xPosts: String(data.xPosts),
        teamMembers: data.teamMembers,
      });
    }
  }, [data]);

  const save = async () => {
    setSaving(true);
    if (await action('/admin/access/free-plan', 'PUT', toLimits(form))) {
      await mutate();
      onChange();
    }
    setSaving(false);
  };

  return (
    <div className={panelClass}>
      <div className="text-[16px] font-[600]">
        {t('access_free_plan', 'Free plan limits')}
      </div>
      <LimitsFields value={form} onChange={setForm} />
      <div>
        <Button onClick={save} loading={saving} disabled={!data}>
          {t('save', 'Save')}
        </Button>
      </div>
    </div>
  );
};
