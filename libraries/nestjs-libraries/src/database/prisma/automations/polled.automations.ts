// Automations of the networks without webhooks: the inbox sync brings their
// comments, only the public reply exists there
import {
  automationsEnabled,
  polledAutomationsEnabled,
} from '@gitroom/helpers/utils/automations.enabled';

// automatic replies one channel sends in 24 hours at most. YouTube's API quota
// is shared by all the customers of the instance
export const POLLED_NETWORKS: Record<string, { dailyCap: number }> = {
  threads: { dailyCap: 100 },
  youtube: { dailyCap: 20 },
};

// an older comment is no longer answered
export const POLLED_COMMENT_MAX_AGE = 24 * 3600_000;

// names and texts of commenters are kept under the 30 days of YouTube's
// policies, the cleanup runs once a day
export const POLLED_DATA_RETENTION = 29 * 24 * 3600_000;

export const DAILY_CAP_REASON =
  'The daily limit of automatic replies of this channel is reached';

export const isPolledPlatform = (platform: string) =>
  Object.prototype.hasOwnProperty.call(POLLED_NETWORKS, platform);

export const platformAutomationsEnabled = (platform: string) =>
  isPolledPlatform(platform)
    ? polledAutomationsEnabled()
    : automationsEnabled();

export const canBeAnswered = (
  comment: { isOwn: boolean; canReply: boolean; publishedAt: Date },
  now = new Date()
) =>
  !comment.isOwn &&
  comment.canReply &&
  now.getTime() - comment.publishedAt.getTime() < POLLED_COMMENT_MAX_AGE;
