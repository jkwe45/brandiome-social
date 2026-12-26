'use client';

import { useEffect, useRef, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  ErrorKind,
  errorKind,
  fallbackFileName,
  filenameFromDisposition,
} from '@gitroom/frontend/components/reports/report.utils';

const saveFile = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // some browsers read the address after the click returns
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export type DownloadState =
  | { step: 'idle' | 'working' | 'done' }
  | { step: 'failed'; kind: ErrorKind };

// one report at a time, dropped when the dialog closes
export const useReportDownload = () => {
  const fetch = useFetch();
  const [state, setState] = useState<DownloadState>({ step: 'idle' });
  const current = useRef<AbortController | null>(null);

  useEffect(() => () => current.current?.abort(), []);

  const download = async (path: string, prepare: () => Promise<boolean>) => {
    if (current.current) {
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    setState({ step: 'working' });
    let status: number | undefined;
    try {
      if (!(await prepare()) || controller.signal.aborted) {
        setState({ step: 'idle' });
        return;
      }
      const response = await fetch(path, {
        signal: controller.signal,
        headers: { Accept: 'application/pdf' },
      });
      status = response.status;
      const type = response.headers.get('content-type') || '';
      // a proxy can answer 200 with its own page
      if (!response.ok || !type.includes('application/pdf')) {
        setState({ step: 'failed', kind: errorKind(status) });
        return;
      }
      const blob = await response.blob();
      if (controller.signal.aborted) {
        return;
      }
      saveFile(
        blob,
        filenameFromDisposition(
          response.headers.get('content-disposition'),
          fallbackFileName(new Date())
        )
      );
      setState({ step: 'done' });
    } catch (err) {
      if (!controller.signal.aborted) {
        // an answer that broke off is a connection problem too
        setState({ step: 'failed', kind: 'network' });
      }
    } finally {
      current.current = null;
    }
  };

  const reset = () => {
    if (!current.current) {
      setState({ step: 'idle' });
    }
  };

  return { state, download, reset };
};
