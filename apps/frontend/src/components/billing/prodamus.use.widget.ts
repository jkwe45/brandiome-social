'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import type { HostedOrder } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.hosted.order';
import { fitsWidget } from './prodamus.logic';
import { openWidget } from './prodamus.widget';

// Opens the payment of an order the server has made at Prodamus. `release`
// frees the buy buttons once the window is closed
export const useProdamusWidget = (release: () => void) => {
  const t = useT();
  const [opened, setOpened] = useState<{ id: string; open: boolean }>();
  const close = useRef<(() => void) | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      close.current?.();
    };
  }, []);

  const pay = useCallback(
    (id: string, { widgetUrl, pageUrl }: HostedOrder) => {
      // the buyer has left the page while the order was being made
      if (!mounted.current) {
        return;
      }
      const { innerWidth: width, navigator } = window;
      if (!fitsWidget({ width, userAgent: navigator.userAgent })) {
        window.location.assign(pageUrl);
        return;
      }
      close.current = openWidget({
        widgetUrl,
        title: t('billing_payment_window', 'Payment'),
        onClose: () => {
          setOpened({ id, open: false });
          release();
        },
        // the same order: posting the form again would make a second one
        onFail: () => {
          setOpened(undefined);
          window.location.assign(pageUrl);
        },
      });
      setOpened({ id, open: true });
    },
    [t, release]
  );

  return { pay, opened };
};
