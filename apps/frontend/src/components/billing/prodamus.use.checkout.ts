'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import type {
  PayCurrency,
  PlanPeriod,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { useReasonText } from './prodamus.texts';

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

// Makes an order and sends the browser to the payment page with it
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
        const { action, fields } = await response.json();
        submitForm(action, fields);
      } catch {
        toaster.show(reasonText(), 'warning');
        release();
      }
    },
    [fetch, toaster, t, reasonText, release]
  );

  return { buy, pending };
};
