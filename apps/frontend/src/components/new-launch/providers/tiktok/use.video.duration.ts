'use client';

import { useEffect, useState } from 'react';

// seconds, null while the file is read, undefined without a video or when the
// browser can't tell (TikTok still checks it)
export const useVideoDuration = (src?: string) => {
  const [result, setResult] = useState<{ src: string; seconds?: number }>();

  useEffect(() => {
    if (!src) {
      return;
    }

    const video = document.createElement('video');
    const done = (seconds?: number) => setResult({ src, seconds });
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      done(Number.isFinite(video.duration) ? video.duration : undefined);
    video.onerror = () => done(undefined);
    video.src = src;

    return () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
    };
  }, [src]);

  if (!src) {
    return undefined;
  }

  return result?.src === src ? result.seconds : null;
};
