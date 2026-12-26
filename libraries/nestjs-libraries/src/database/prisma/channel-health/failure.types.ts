// Types only: the publish workflow imports them

export type PostFailureOutcome = 'NOT_PUBLISHED' | 'UNKNOWN' | 'PARTIAL';

export type PostFailureReason =
  | 'reconnect'
  | 'disabled'
  | 'rejected'
  | 'unconfirmed'
  | 'comments_failed'
  | 'unknown';

export interface PostFailureReport {
  organizationId: string;
  postId: string;
  outcome: PostFailureOutcome;
  reason: PostFailureReason;
  // the platform's message
  error?: string;
  // the platform was asked to publish
  sent?: boolean;
}
