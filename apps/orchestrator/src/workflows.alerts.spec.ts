import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityFailure,
  ApplicationFailure,
  TimeoutFailure,
  TimeoutType,
} from '@temporalio/common';
import { postWorkflowV113 } from './workflows/post-workflows/post.workflow.v1.1.3';

const activities: Record<string, any> = {};
const patched = vi.hoisted(() => vi.fn());

vi.mock('@temporalio/workflow', async (original) => ({
  ...(await original<any>()),
  proxyActivities: () =>
    new Proxy(
      {},
      {
        get:
          (_target: object, name: string): unknown =>
          (...args: unknown[]): unknown =>
            activities[name](...args),
      }
    ),
  defineSignal: () => ({}),
  setHandler: (): void => undefined,
  sleep: async (): Promise<void> => undefined,
  patched,
}));

const integration = { id: 'c', providerIdentifier: 'x', name: 'n' };
const root = {
  id: 'p1',
  organizationId: 'org',
  state: 'QUEUE',
  publishDate: new Date(),
  settings: '{}',
  integration,
};
const comment = { ...root, id: 'p2' };

const activityError = (cause: Error) =>
  new ActivityFailure(
    'failed',
    'type',
    'id',
    'NON_RETRYABLE_FAILURE' as any,
    'worker',
    cause
  );
const failure = (type: string, message = '', details?: unknown) =>
  activityError(
    new ApplicationFailure(message, type, true, details ? [details] : [])
  );
const timeout = () =>
  activityError(
    new TimeoutFailure('timeout', 'details', TimeoutType.START_TO_CLOSE)
  );
const badBody = () => failure('bad_body', 'Too long');
const published = (id: string) => [
  { id, postId: `r-${id}`, releaseURL: 'u', status: 'success' },
];
const pending = [{ id: 'p1', postId: '', status: 'pending', pendingData: {} }];

const run = () =>
  postWorkflowV113({ taskQueue: 'x', postId: 'p1', organizationId: 'org' });

const reports = () =>
  activities.reportPostFailure.mock.calls.map((call: any[]) => ({
    outcome: call[0].outcome,
    reason: call[0].reason,
  }));

describe('publish workflow failure reports', () => {
  beforeEach(() => {
    patched.mockReset().mockReturnValue(true);
    Object.assign(activities, {
      getPost: vi.fn(async () => root),
      getPostsList: vi.fn(async () => [root]),
      holdForApproval: vi.fn(async () => false),
      isCommentable: vi.fn(async () => true),
      postSocialPending: vi.fn(async () => published('p1')),
      postComment: vi.fn(async () => published('p2')),
      checkPostStatus: vi.fn(async () => ({
        status: 'completed',
        postId: 'r',
        releaseURL: 'u',
      })),
      finalizePost: vi.fn(),
      updatePost: vi.fn(),
      changeState: vi.fn(),
      inAppNotification: vi.fn(),
      sendWebhooks: vi.fn(),
      internalPlugs: vi.fn(async () => []),
      globalPlugs: vi.fn(async () => []),
      refreshTokenWithCause: vi.fn(async () => false),
      reportPostFailure: vi.fn(),
    });
  });

  const main = (error: () => unknown) => {
    activities.postSocialPending = vi.fn(async () => {
      throw error();
    });
  };

  const NOT = 'NOT_PUBLISHED';
  const cases: [string, () => void, string, string][] = [
    [
      'reconnect needed',
      () => {
        activities.getPostsList = vi.fn(async () => [
          { ...root, integration: { ...integration, refreshNeeded: true } },
        ]);
      },
      NOT,
      'reconnect',
    ],
    [
      'channel disabled',
      () => {
        activities.getPostsList = vi.fn(async () => [
          { ...root, integration: { ...integration, disabled: true } },
        ]);
      },
      NOT,
      'disabled',
    ],
    [
      'token not renewed',
      () => main(() => failure('refresh_token')),
      NOT,
      'reconnect',
    ],
    ['rejected main post', () => main(badBody), NOT, 'rejected'],
    [
      'rejected but possibly published',
      () => main(() => failure('bad_body', 'x', { unconfirmed: true })),
      'UNKNOWN',
      'unconfirmed',
    ],
    ['timeout', () => main(timeout), 'UNKNOWN', 'unconfirmed'],
    [
      'retries used up',
      () => main(() => new Error('network')),
      'UNKNOWN',
      'unconfirmed',
    ],
    [
      'rejected after an attempt with an unknown end',
      () => {
        activities.postSocialPending = vi
          .fn()
          .mockRejectedValueOnce(new Error('network'))
          .mockRejectedValue(badBody());
      },
      'UNKNOWN',
      'unconfirmed',
    ],
    [
      'published but not saved',
      () => {
        activities.updatePost = vi.fn(async () => {
          throw new Error('db');
        });
      },
      'UNKNOWN',
      'unconfirmed',
    ],
    [
      'pending check cannot renew the token',
      () => {
        activities.postSocialPending = vi.fn(async () => pending);
        activities.checkPostStatus = vi.fn(async () => {
          throw failure('refresh_token');
        });
      },
      'UNKNOWN',
      'unconfirmed',
    ],
    [
      'pending check says rejected',
      () => {
        activities.postSocialPending = vi.fn(async () => pending);
        activities.checkPostStatus = vi.fn(async () => {
          throw badBody();
        });
      },
      NOT,
      'rejected',
    ],
    [
      'rejected after a finalize with an unknown end',
      () => {
        activities.postSocialPending = vi.fn(async () => pending);
        activities.checkPostStatus = vi
          .fn()
          .mockResolvedValueOnce({ status: 'ready', pendingData: {} })
          .mockRejectedValue(badBody());
        activities.finalizePost = vi.fn(async () => {
          throw timeout();
        });
      },
      'UNKNOWN',
      'unconfirmed',
    ],
    [
      'no verdict after every check',
      () => {
        activities.postSocialPending = vi.fn(async () => pending);
        activities.checkPostStatus = vi.fn(async () => ({
          status: 'pending',
          pendingData: {},
        }));
      },
      'UNKNOWN',
      'unconfirmed',
    ],
    [
      'already published state',
      () => {
        activities.getPost = vi.fn(async () => ({
          ...root,
          state: 'PUBLISHED',
        }));
      },
      'UNKNOWN',
      'unknown',
    ],
    [
      'no post',
      () => {
        activities.getPost = vi.fn(async () => false);
      },
      'UNKNOWN',
      'unknown',
    ],
    [
      'empty thread',
      () => {
        activities.getPostsList = vi.fn(async () => []);
      },
      'UNKNOWN',
      'unknown',
    ],
  ];

  it.each(cases)('%s', async (_name, arrange, outcome, reason) => {
    arrange();
    await run();

    expect(reports()).toEqual([{ outcome, reason }]);
    expect(patched).toHaveBeenCalledWith('post-failure-alert');
  });

  const commentCases: [string, () => unknown][] = [
    ['rejected', badBody],
    ['timed out', timeout],
    ['token not renewed', () => failure('refresh_token')],
    ['out of retries', () => new Error('network')],
  ];

  it.each(commentCases)('a comment %s is PARTIAL', async (_name, error) => {
    activities.getPostsList = vi.fn(async () => [root, comment]);
    activities.postComment = vi.fn(async () => {
      throw error();
    });
    await run();

    expect(reports()).toEqual([
      { outcome: 'PARTIAL', reason: 'comments_failed' },
    ]);
  });

  it('sends the platform message only for a rejection', async () => {
    main(badBody);
    await run();

    expect(activities.reportPostFailure.mock.calls[0][0]).toMatchObject({
      postId: 'p1',
      organizationId: 'org',
      error: 'Too long',
      sent: true,
    });
  });

  it('reports nothing for a published post', async () => {
    await run();

    expect(activities.reportPostFailure).not.toHaveBeenCalled();
  });

  it('keeps the outcome when the report fails', async () => {
    main(badBody);
    activities.reportPostFailure = vi.fn(async () => {
      throw new Error('database is away');
    });

    await expect(run()).resolves.toBe(false);
    expect(activities.changeState).toHaveBeenCalledTimes(1);
  });

  it('does not report on a run replayed from before the patch', async () => {
    patched.mockImplementation((id: string) => id !== 'post-failure-alert');
    main(badBody);
    await run();

    expect(activities.reportPostFailure).not.toHaveBeenCalled();
  });
});
