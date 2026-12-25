import {
  continueAsNew,
  proxyActivities,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import type { FollowersActivity } from '@gitroom/orchestrator/activities/followers.activity';

const { snapshotFollowers } = proxyActivities<FollowersActivity>({
  startToCloseTimeout: '30 minute',
  taskQueue: 'main',
  retry: { maximumAttempts: 1 },
});

// The daily follower counts. It wakes up four times a day, but a channel is
// asked only until it has a count for the day: the later rounds cover failures
export async function followerSnapshotWorkflow() {
  let loops = 0;
  while (true) {
    try {
      let cursor: string | undefined;
      do {
        cursor = await snapshotFollowers(cursor);
      } while (cursor);
    } catch (err) {
      /** the next round **/
    }

    await sleep('6 hours');

    // keep the history small
    if (++loops >= 24 || workflowInfo().continueAsNewSuggested) {
      return await continueAsNew<typeof followerSnapshotWorkflow>();
    }
  }
}
