import { describe, expect, it } from 'vitest';
import { localizeMessage } from '@gitroom/react/translation/localize.message';

const t = (key: string, fallback: string, params?: Record<string, unknown>) =>
  `${key}:${fallback}${params?.count ? ` (${params.count})` : ''}`;

describe('localizeMessage', () => {
  it('translates a server sign-in error', () => {
    expect(localizeMessage(t, 'Invalid user name or password')).toBe(
      'error_invalid_login:Invalid user name or password'
    );
  });

  it('translates a form validation message with its number', () => {
    expect(
      localizeMessage(t, 'password must be longer than or equal to 3 characters')
    ).toBe('error_too_short:At least {{count}} characters (3)');
  });

  it('translates the required and email messages of any field', () => {
    expect(localizeMessage(t, 'company should not be empty')).toContain(
      'error_required'
    );
    expect(localizeMessage(t, 'email must be an email')).toContain(
      'error_email'
    );
  });

  it('keeps what it does not know and empty values', () => {
    expect(localizeMessage(t, 'Something new')).toBe('Something new');
    expect(localizeMessage(t, undefined)).toBeUndefined();
  });
});
