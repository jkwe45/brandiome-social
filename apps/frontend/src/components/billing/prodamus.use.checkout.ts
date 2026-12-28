'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import type {
  PayCurrency,
  PlanPeriod,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import type { HostedOrder } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.hosted.order';
import { useReasonText } from './prodamus.texts';
import { useProdamusWidget } from './prodamus.use.widget';

const submitForm = (action: string, fields: Record<string, string>) => {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = action;
  Object.entries(fields).forEach(([name, value]) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();
  form.remove();
};

// Makes an order and opens its payment: in a window over this page where that
// works, otherwise on the payment page
export const useProdamusCheckout = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const reasonText = useReasonText();
  // a ref, so a second click before the next render makes no second order
  const busy = useRef(false);
  const [pending, setPending] = useState<string | null>(null);

  const release = useCallback(() => {
    busy.current = false;
    setPending(null);
  }, []);

  // coming back with the browser's back button restores the page as it was
  useEffect(() => {
    window.addEventListener('pageshow', release);
    return () => window.removeEventListener('pageshow', release);
  }, [release]);

  const { pay, opened } = useProdamusWidget(release);

  const buy = useCallback(
    async (
      plan: string,
      period: PlanPeriod,
      currency: PayCurrency,
      language: string
    ) => {
      if (busy.current) {
        return;
      }
      busy.current = true;
      setPending(plan);
      try {
        const response = await fetch('/billing/prodamus/orders', {
          method: 'POST',
          body: JSON.stringify({ plan, period, currency, language }),
        });
        if (!response.ok) {
          const { reason } = await response.json().catch(() => ({}));
          toaster.show(
            response.status === 429
              ? t(
                  'billing_too_many_orders',
                  'Too many attempts, try again tomorrow'
                )
              : reasonText(reason),
            'warning'
          );
          release();
          return;
        }
        const { id, action, fields, hosted } = (await response.json()) as {
          id: string;
          action: string;
          fields: Record<string, string>;
          hosted?: HostedOrder | null;
        };
        // without it the browser posts the form itself, as before
        if (hosted) {
          pay(id, hosted);
        } else {
          submitForm(action, fields);
        }
      } catch {
        toaster.show(reasonText(), 'warning');
        release();
      }
    },
    [fetch, toaster, t, reasonText, release, pay]
  );

  return { buy, pending, opened };
};
