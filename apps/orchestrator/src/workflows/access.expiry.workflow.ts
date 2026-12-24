import {
  continueAsNew,
  proxyActivities,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import type { AccessActivity } from '@gitroom/orchestrator/activities/access.activity';

const { endExpiredAccess } = proxyActivities<AccessActivity>({
  startToCloseTimeout: '10 minute',
  taskQueue: 'main',
  retry: { maximumAttempts: 1 },
});

// Every hour: turns off what expired grants and hand-assigned plans gave. The
// limits themselves end at the expiry moment, this disables the extra channels
export async function accessExpiryWorkflow() {
  let loops = 0;
  while (true) {
    try {
      await endExpiredAccess();
    } catch (err) {
      /** the next round **/
    }

    await sleep('1 hour');

    // keep the history small
    if (++loops >= 24 || workflowInfo().continueAsNewSuggested) {
      return await continueAsNew<typeof accessExpiryWorkflow>();
    }
  }
}
