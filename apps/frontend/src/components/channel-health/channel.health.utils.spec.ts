import { describe, expect, it } from 'vitest';
import {
  Channel,
  channelAction,
  channelHealthy,
  isTelegramBotUrl,
  linkLanguage,
  outcomeNote,
  postPath,
  reasonText,
  reconnectsInCalendar,
  retryProblem,
  sortChannels,
  stateInfo,
  TELEGRAM_POLL_TIMEOUT,
  telegramPollState,
} from './channel.health.utils';

const channel = (name: string, state: Channel['state']): Channel => ({
  id: name,
  name,
  picture: '',
  providerIdentifier: 'x',
  customer: null,
  state,
  expiresAt: null,
  lastPublishedAt: null,
  lastFailure: null,
});

describe('sortChannels', () => {
  it('puts problems first and sorts by name inside a state', () => {
    const list = [
      channel('b', 'OK'),
      channel('e', 'DISABLED'),
      channel('a', 'OK'),
      channel('d', 'EXPIRING'),
      channel('f', 'FAILING'),
      channel('c', 'RECONNECT'),
    ];
    expect(sortChannels(list).map((item) => item.name)).toEqual([
      'c',
      'f',
      'd',
      'e',
      'a',
      'b',
    ]);
  });

  it('does not change the given list', () => {
    const list = [channel('b', 'OK'), channel('a', 'RECONNECT')];
    sortChannels(list);
    expect(list.map((item) => item.name)).toEqual(['b', 'a']);
  });
});

describe('channel state', () => {
  it('gives every state a label, an advice and a symbol', () => {
    for (const state of [
      'OK',
      'RECONNECT',
      'EXPIRING',
      'DISABLED',
      'FAILING',
    ] as const) {
      const info = stateInfo(state);
      expect(info.label.key).toBeTruthy();
      expect(info.advice.key).toBeTruthy();
      expect(info.symbol).toBeTruthy();
    }
  });

  it('offers the action that fixes the state', () => {
    expect(channelAction('RECONNECT')).toBe('reconnect');
    expect(channelAction('EXPIRING')).toBe('reconnect');
    expect(channelAction('DISABLED')).toBe('calendar');
    expect(channelAction('FAILING')).toBe('failures');
    expect(channelAction('OK')).toBeNull();
  });

  it('is healthy only when every channel is OK', () => {
    expect(channelHealthy([channel('a', 'OK')])).toBe(true);
    expect(channelHealthy([channel('a', 'OK'), channel('b', 'FAILING')])).toBe(
      false
    );
  });

  it('sends credential, extension and unknown channels to the calendar', () => {
    expect(reconnectsInCalendar(undefined)).toBe(true);
    expect(reconnectsInCalendar({ internalId: '' })).toBe(true);
    expect(
      reconnectsInCalendar({ internalId: '1', isCustomFields: true })
    ).toBe(true);
    expect(
      reconnectsInCalendar({ internalId: '1', isChromeExtension: true })
    ).toBe(true);
    expect(reconnectsInCalendar({ internalId: '1' })).toBe(false);
  });
});

describe('failures', () => {
  it('has a text for each reason and falls back to unknown', () => {
    expect(reasonText('reconnect').key).toBe('health_reason_reconnect');
    expect(reasonText('comments_failed').key).toBe(
      'health_reason_comments_failed'
    );
    expect(reasonText('something_new').key).toBe('health_reason_unknown');
    expect(reasonText('toString').key).toBe('health_reason_unknown');
  });

  it('warns when something may already be published', () => {
    expect(outcomeNote('UNKNOWN')?.key).toBe('health_check_account');
    expect(outcomeNote('PARTIAL')?.key).toBe('health_partial');
    expect(outcomeNote('NOT_PUBLISHED')).toBeNull();
  });

  it('links to the post', () => {
    expect(postPath('a b/c')).toBe('/p/a%20b%2Fc?share=true');
  });
});

describe('retryProblem', () => {
  it('keeps the reason of a refusal', () => {
    expect(retryProblem(409, { message: 'Already retried' })).toEqual({
      text: expect.objectContaining({ key: 'health_retry_refused' }),
      detail: 'Already retried',
    });
  });

  it('ignores a message that is not text', () => {
    expect(retryProblem(409, { message: { a: 1 } }).detail).toBeNull();
    expect(retryProblem(409, null).detail).toBeNull();
  });

  it('tells a missing post from other errors', () => {
    expect(retryProblem(404, {}).text.key).toBe('health_retry_gone');
    expect(retryProblem(500, { message: 'boom' })).toEqual({
      text: expect.objectContaining({ key: 'health_action_failed' }),
      detail: null,
    });
  });
});

describe('telegram', () => {
  it('waits for two minutes, then gives up', () => {
    expect(TELEGRAM_POLL_TIMEOUT).toBe(120_000);
    expect(telegramPollState(1000, 1000, false)).toBe('waiting');
    expect(telegramPollState(1000, 120_999, false)).toBe('waiting');
    expect(telegramPollState(1000, 121_000, false)).toBe('timeout');
  });

  it('stops as soon as the account is linked', () => {
    expect(telegramPollState(1000, 999_999, true)).toBe('linked');
  });

  it('accepts only a bot link of Telegram', () => {
    expect(isTelegramBotUrl('https://t.me/some_bot?start=abc')).toBe(true);
    expect(isTelegramBotUrl('http://t.me/some_bot')).toBe(false);
    expect(isTelegramBotUrl('https://t.me.example.com/bot')).toBe(false);
    expect(isTelegramBotUrl('javascript:alert(1)')).toBe(false);
    expect(isTelegramBotUrl(undefined)).toBe(false);
  });

  it('asks for the language of the app, ru or en', () => {
    expect(linkLanguage('ru')).toBe('ru');
    expect(linkLanguage('ru-RU')).toBe('ru');
    expect(linkLanguage('de')).toBe('en');
    expect(linkLanguage(undefined)).toBe('en');
  });
});
