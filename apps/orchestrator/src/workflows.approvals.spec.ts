import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const root = {
  id: 'p1',
  organizationId: 'org',
  state: 'QUEUE',
  publishDate: new Date(),
  settings: '{}',
  integration: { id: 'c', providerIdentifier: 'x', name: 'n' },
};

describe('publish workflow and the approval gate', () => {
  beforeEach(() => {
    patched.mockReset().mockReturnValue(true);
    Object.assign(activities, {
      getPost: vi.fn(async () => root),
      getPostsList: vi.fn(async () => [root]),
      holdForApproval: vi.fn(async () => true),
      isCommentable: vi.fn(async () => true),
      postSocialPending: vi.fn(async () => {
        throw new Error('stop here');
      }),
      changeState: vi.fn(),
      inAppNotification: vi.fn(),
    });
  });

  const run = (postNow = false) =>
    postWorkflowV113({
      taskQueue: 'x',
      postId: 'p1',
      organizationId: 'org',
      postNow,
    });

  it.each([false, true])(
    'publishes nothing when the post is held (postNow %s)',
    async (postNow) => {
      await run(postNow);

      expect(patched).toHaveBeenCalledWith('client-approval-gate');
      expect(activities.holdForApproval).toHaveBeenCalledWith('org', 'p1', [
        root,
      ]);
      expect(activities.postSocialPending).not.toHaveBeenCalled();
      expect(activities.changeState).not.toHaveBeenCalled();
    }
  );

  it('holds before anything else can mark the post', async () => {
    activities.getPostsList = vi.fn(async () => [
      {
        ...root,
        integration: { ...root.integration, refreshNeeded: true },
      },
    ]);
    await run();

    expect(activities.changeState).not.toHaveBeenCalled();
  });

  it('publishes nothing when the check fails', async () => {
    activities.holdForApproval = vi.fn(async () => {
      throw new Error('database is away');
    });

    await expect(run()).rejects.toThrow('database is away');
    expect(activities.postSocialPending).not.toHaveBeenCalled();
  });

  it('goes on to publish when the post passes', async () => {
    activities.holdForApproval = vi.fn(async () => false);
    await run();

    expect(activities.postSocialPending).toHaveBeenCalled();
  });

  it('does not ask on a run that is replayed from before the gate', async () => {
    patched.mockReturnValue(false);
    await run();

    expect(activities.holdForApproval).not.toHaveBeenCalled();
    expect(activities.postSocialPending).toHaveBeenCalled();
  });
});
