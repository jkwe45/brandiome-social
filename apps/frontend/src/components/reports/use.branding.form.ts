'use client';

import { useEffect, useRef, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  ErrorKind,
  errorKind,
  logoProblem,
  normalizeName,
} from '@gitroom/frontend/components/reports/report.utils';
import { useReportBranding } from '@gitroom/frontend/components/reports/use.reports';

export const useBrandingForm = () => {
  const fetch = useFetch();
  const { data, error, mutate } = useReportBranding();
  // null: the name field was not touched
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState<'name' | 'logo' | null>(null);
  const [problem, setProblem] = useState<ErrorKind | 'type' | 'size' | null>(
    null
  );
  const current = useRef<AbortController | null>(null);

  useEffect(() => () => current.current?.abort(), []);

  const name = draft ?? data?.name ?? '';
  const dirty =
    !!data?.canEdit &&
    draft !== null &&
    normalizeName(draft) !== (data.name || null);

  const send = async (
    what: 'name' | 'logo',
    path: string,
    options: RequestInit
  ) => {
    if (current.current) {
      return false;
    }
    const controller = new AbortController();
    current.current = controller;
    setSaving(what);
    setProblem(null);
    try {
      const response = await fetch(path, {
        ...options,
        signal: controller.signal,
      });
      if (!response.ok) {
        setProblem(errorKind(response.status));
        return false;
      }
      await mutate(await response.json(), { revalidate: false });
      return true;
    } catch (err) {
      if (!controller.signal.aborted) {
        setProblem('network');
      }
      return false;
    } finally {
      current.current = null;
      setSaving(null);
    }
  };

  const saveName = async () => {
    if (!dirty) {
      return true;
    }
    const saved = await send('name', '/reports/branding', {
      method: 'PUT',
      body: JSON.stringify({ name: normalizeName(name) }),
    });
    if (saved) {
      setDraft(null);
    }
    return saved;
  };

  const uploadLogo = async (file: File) => {
    const wrong = logoProblem(file);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    const body = new FormData();
    body.append('file', file);
    await send('logo', '/reports/branding/logo', { method: 'POST', body });
  };

  const removeLogo = () =>
    send('logo', '/reports/branding/logo', { method: 'DELETE' });

  return {
    data,
    error,
    reload: mutate,
    name,
    setName: setDraft,
    dirty,
    saving,
    problem,
    saveName,
    uploadLogo,
    removeLogo,
  };
};

export type BrandingForm = ReturnType<typeof useBrandingForm>;
