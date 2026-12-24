import {
  continueAsNew,
  proxyActivities,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import type { InboxActivity } from '@gitroom/orchestrator/activities/inbox.activity';

// no retries: a failed channel waits for the next round, a repeat would only
// use up the platform limits
const { listInboxChannels, syncInboxChannel, notifyInboxLeads } =
  proxyActivities<InboxActivity>({
    startToCloseTimeout: '10 minute',
    taskQueue: 'main',
    retry: { maximumAttempts: 1 },
  });

const AT_ONCE = 5;

async function syncInboxChannels(organizationId?: string) {
  let cursor: string | undefined;
  do {
    const channels = await listInboxChannels({ organizationId, cursor });
    for (let i = 0; i < channels.length; i += AT_ONCE) {
      await Promise.all(
        channels.slice(i, i + AT_ONCE).map((channel) =>
          syncInboxChannel({
            integrationId: channel.id,
            organizationId: channel.organizationId,
          }).catch(() => {
            /** the next round **/
          })
        )
      );
    }
    cursor = channels[channels.length - 1]?.id;
  } while (cursor);

  // after all channels: one email per organization for the round
  await notifyInboxLeads({ organizationId });
}

// Every 15 minutes, for every channel with an inbox
export async function inboxSyncWorkflow() {
  let loops = 0;
  while (true) {
    try {
      await syncInboxChannels();
    } catch (err) {
      /** the next round **/
    }

    await sleep('15 minutes');

    // keep the history small
    if (++loops >= 24 || workflowInfo().continueAsNewSuggested) {
      return await continueAsNew<typeof inboxSyncWorkflow>();
    }
  }
}

// The Refresh button: one round for one organization
export async function inboxRefreshWorkflow({
  organizationId,
}: {
  organizationId: string;
}) {
  await syncInboxChannels(organizationId);
}
