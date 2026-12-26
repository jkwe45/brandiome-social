import type { ErrorKind } from '@gitroom/frontend/components/reports/report.utils';

type Message = [key: string, text: string];

const COMMON: Partial<Record<ErrorKind, Message>> = {
  plan: ['report_needs_a_plan', 'PDF reports are part of the paid plans'],
  busy: [
    'report_error_busy',
    'Too many requests. Wait a minute and try again.',
  ],
  network: [
    'report_error_network',
    'No connection. Check the internet and try again.',
  ],
};

export const downloadMessage = (kind: ErrorKind): Message =>
  COMMON[kind] ||
  (
    {
      not_found: [
        'report_error_not_found',
        'There are no channels to report on. Choose something else.',
      ],
      forbidden: [
        'report_error_forbidden',
        'You do not have access to this report.',
      ],
      timeout: [
        'report_error_timeout',
        'It took too long. Try a shorter period or one channel.',
      ],
    } as Partial<Record<ErrorKind, Message>>
  )[kind] || ['report_error_other', 'Could not make the report. Try again.'];

export const logoMessage = (kind: ErrorKind | 'type' | 'size'): Message =>
  (kind === 'type' || kind === 'invalid'
    ? [
        'report_logo_wrong_type',
        'This file does not fit. Choose a PNG, JPEG or WebP picture.',
      ]
    : kind === 'size' || kind === 'too_big'
    ? [
        'report_logo_too_big',
        'The file is larger than 2 MB. Choose a smaller one.',
      ]
    : kind === 'forbidden'
    ? ['report_branding_forbidden', 'Only an administrator can change this.']
    : COMMON[kind as ErrorKind] || [
        'report_branding_failed',
        'Could not save. Try again.',
      ]) as Message;
