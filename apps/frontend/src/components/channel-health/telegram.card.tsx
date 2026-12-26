'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import copy from 'copy-to-clipboard';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import i18next from '@gitroom/react/translation/i18next';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  actionFailed,
  isTelegramBotUrl,
  linkLanguage,
  TELEGRAM_POLL_INTERVAL,
  telegramPollState,
} from '@gitroom/frontend/components/channel-health/channel.health.utils';
import { useTelegramStatus } from '@gitroom/frontend/components/channel-health/use.channel.health';
import { HealthLoadError } from '@gitroom/frontend/components/channel-health/health.load.error';

const button = 'whitespace-nowrap';

// one request at a time, a double click does nothing
const useSingleRun = () => {
  const busy = useRef(false);
  const toaster = useToaster();
  const t = useT();
  const [working, setWorking] = useState(false);
  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (busy.current) {
        return;
      }
      busy.current = true;
      setWorking(true);
      try {
        await action();
      } catch (err) {
        toaster.show(t(actionFailed.key, actionFailed.fallback), 'warning');
      } finally {
        busy.current = false;
        setWorking(false);
      }
    },
    [toaster, t]
  );
  return { working, run };
};

const BotLink: FC<{ url: string }> = ({ url }) => {
  const t = useT();
  const toaster = useToaster();
  return (
    <div className="flex flex-col gap-[6px]">
      <div className="text-[13px] text-textItemBlur">
        {t(
          'health_telegram_link_hint',
          'If Telegram did not open, copy the link and open it yourself. Then press Start in the bot.'
        )}
      </div>
      <div className="flex gap-[8px] mobile:flex-col">
        <input
          readOnly
          value={url}
          aria-label={t('health_telegram_link', 'Link to the Telegram bot')}
          onFocus={(event) => event.target.select()}
          className="flex-1 mobile:flex-none min-w-0 h-[40px] px-[12px] rounded-[12px] border border-newTableBorder bg-newBgColorInner text-[13px] font-mono outline-none focus:border-btnPrimary"
        />
        <Button
          secondary={true}
          className={button}
          onClick={() => {
            const copied = copy(url);
            toaster.show(
              copied
                ? t('link_copied_to_clipboard', 'Link copied to clipboard')
                : t(
                    'health_telegram_copy_failed',
                    'Could not copy, select the link and copy it'
                  ),
              copied ? 'success' : 'warning'
            );
          }}
        >
          {t('health_telegram_copy', 'Copy link')}
        </Button>
      </div>
    </div>
  );
};

const Linked: FC<{ username: string | null; reload: () => void }> = ({
  username,
  reload,
}) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const { working, run } = useSingleRun();

  const test = () =>
    run(async () => {
      const response = await fetch('/channel-health/telegram/test', {
        method: 'POST',
      });
      if (response.status === 429) {
        toaster.show(
          t(
            'health_telegram_test_wait',
            'Wait a minute before the next test message'
          ),
          'warning'
        );
        return;
      }
      if (!response.ok) {
        // a blocked bot removes the link on the server
        reload();
        throw new Error(String(response.status));
      }
      toaster.show(
        t('health_telegram_test_sent', 'Test message sent'),
        'success'
      );
    });

  const disconnect = () =>
    run(async () => {
      const confirmed = await deleteDialog(
        t(
          'health_telegram_disconnect_confirm',
          'You will stop receiving failure alerts in Telegram.'
        ),
        t('health_telegram_disconnect', 'Disconnect'),
        undefined,
        t('cancel', 'Cancel'),
        true
      );
      if (!confirmed) {
        return;
      }
      const response = await fetch('/channel-health/telegram', {
        method: 'DELETE',
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      reload();
    });

  return (
    <>
      <div className="text-[14px] break-words">
        {username
          ? t('health_telegram_linked_as', 'Connected: @{{username}}', {
              username,
              interpolation: { escapeValue: false },
            })
          : t('health_telegram_linked', 'Telegram is connected')}
      </div>
      <div className="flex gap-[8px] flex-wrap mobile:flex-col">
        <Button
          secondary={true}
          className={button}
          disabled={working}
          onClick={test}
        >
          {t('health_telegram_test', 'Send a test message')}
        </Button>
        <Button
          secondary={true}
          className={clsx(button, '!text-red-700')}
          disabled={working}
          onClick={disconnect}
        >
          {t('health_telegram_disconnect', 'Disconnect')}
        </Button>
      </div>
    </>
  );
};

export const TelegramCard: FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const { working, run } = useSingleRun();
  const [link, setLink] = useState<{ url: string; startedAt: number }>();
  const [timedOut, setTimedOut] = useState(false);
  const waiting = !!link && !timedOut;
  const { data, error, mutate } = useTelegramStatus(
    waiting ? TELEGRAM_POLL_INTERVAL : 0
  );
  const linked = !!data?.linked;

  useEffect(() => {
    if (!link || timedOut) {
      return;
    }
    const timer = setInterval(() => {
      if (telegramPollState(link.startedAt, Date.now(), false) === 'timeout') {
        setTimedOut(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [link, timedOut]);

  useEffect(() => {
    if (link && linked) {
      setLink(undefined);
      toaster.show(
        t('health_telegram_linked', 'Telegram is connected'),
        'success'
      );
    }
  }, [link, linked]);

  const connect = () =>
    run(async () => {
      // opened before the request, a later window.open is blocked as a popup
      const opened = window.open('', '_blank');
      if (opened) {
        opened.opener = null;
      }
      try {
        const response = await fetch('/channel-health/telegram/link', {
          method: 'POST',
          body: JSON.stringify({
            language: linkLanguage(i18next.resolvedLanguage),
          }),
        });
        const url = response.ok ? (await response.json()).url : undefined;
        if (!isTelegramBotUrl(url)) {
          throw new Error(String(response.status));
        }
        if (opened) {
          opened.location.href = url;
        }
        setTimedOut(false);
        setLink({ url, startedAt: Date.now() });
      } catch (err) {
        opened?.close();
        throw err;
      }
    });

  if (error && !data) {
    return (
      <div className={className}>
        <HealthLoadError retry={mutate} />
      </div>
    );
  }
  if (!data?.available) {
    return null;
  }

  return (
    <section
      aria-labelledby="telegram-alerts-title"
      className={clsx(
        'flex flex-col gap-[10px] rounded-[12px] border border-newTableBorder p-[16px] mobile:p-[12px]',
        className
      )}
    >
      <div className="flex flex-col gap-[2px]">
        <h2 id="telegram-alerts-title" className="text-[16px] font-[600]">
          {t('health_telegram_title', 'Alerts in Telegram')}
        </h2>
        <div className="text-[13px] text-textItemBlur">
          {t(
            'health_telegram_description',
            'Get a message when a post fails or a channel needs attention.'
          )}
        </div>
      </div>
      {linked ? (
        <Linked username={data.username} reload={mutate} />
      ) : (
        <>
          <Button
            className={clsx(button, 'self-start mobile:self-stretch')}
            loading={working}
            onClick={connect}
          >
            {t('health_telegram_connect', 'Connect Telegram')}
          </Button>
          {!!link && <BotLink url={link.url} />}
          <div aria-live="polite" className="text-[13px] empty:hidden">
            {!!link &&
              (timedOut
                ? t(
                    'health_telegram_timeout',
                    'Telegram is not connected yet. Press Start in the bot and check again.'
                  )
                : t('health_telegram_waiting', 'Waiting for Telegram…'))}
          </div>
          {!!link && timedOut && (
            <Button
              secondary={true}
              className={clsx(button, 'self-start mobile:self-stretch')}
              onClick={() => mutate()}
            >
              {t('health_telegram_check', 'Check again')}
            </Button>
          )}
        </>
      )}
    </section>
  );
};
