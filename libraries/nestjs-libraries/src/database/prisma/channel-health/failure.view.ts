import type { PostFailure } from '@prisma/client';
import { plainText } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.messages';
import { SocialProvider } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import type { ChannelRow, PostRow } from './channel.health.repository';

// time between marking the post and storing the failure
const SAME_RUN = 60 * 1000;

// Only when it is certain that nothing was published, and the post is still as
// that run left it
export const canRetry = (
  failure: PostFailure,
  post: PostRow,
  latest: boolean
) =>
  latest &&
  failure.outcome === 'NOT_PUBLISHED' &&
  !failure.retriedAt &&
  post.state === 'ERROR' &&
  !post.releaseId &&
  !post.deletedAt &&
  !post.parentPostId &&
  !post.integration.deletedAt &&
  post.updatedAt.getTime() <= failure.createdAt.getTime() + SAME_RUN;

export const failureView = (
  failure: PostFailure,
  post: PostRow,
  latest: boolean
) => ({
  id: failure.id,
  postId: failure.postId,
  content: plainText(post.content, 200),
  publishDate: post.publishDate.toISOString(),
  createdAt: failure.createdAt.toISOString(),
  reason: failure.reason,
  detail: failure.detail,
  outcome: failure.outcome,
  canRetry: canRetry(failure, post, latest),
  integration: {
    id: post.integration.id,
    name: post.integration.name,
    picture: post.integration.picture || '',
    providerIdentifier: post.integration.providerIdentifier,
  },
});

export type FailureView = ReturnType<typeof failureView>;

// false when the system can get a new token by itself
export const cannotRenew = (
  provider: Pick<SocialProvider, 'tokenCannotBeRenewed'> | undefined,
  channel: Pick<ChannelRow, 'refreshToken'>
) => !!provider && (!!provider.tokenCannotBeRenewed || !channel.refreshToken);
