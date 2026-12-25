'use client';

import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { InboxChannel } from '@gitroom/frontend/components/inbox/use.inbox';

export const useInboxProblem = () => {
  const t = useT();
  return (channel: InboxChannel) => {
    if (channel.needsReconnect || channel.errorCode === 'auth') {
      return t(
        'inbox_reconnect_channel',
        'This channel needs to be reconnected'
      );
    }
    if (channel.disabled) {
      return t('inbox_channel_disabled', 'This channel is disabled');
    }
    if (channel.errorCode === 'permission') {
      return t('inbox_error_permission', channel.error!);
    }
    if (channel.errorCode === 'quota') {
      return t('inbox_error_quota', channel.error!);
    }
    if (channel.errorCode) {
      return t(
        'inbox_error_failed',
        'Could not read the comments, we will try again'
      );
    }
    return '';
  };
};
