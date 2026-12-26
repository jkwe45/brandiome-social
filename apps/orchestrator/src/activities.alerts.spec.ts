import { describe, expect, it, vi } from 'vitest';
import { PostActivity } from './activities/post.activity';

vi.mock('@temporalio/activity', async (original) => ({
  ...(await original<any>()),
  Context: {
    current: () => ({ info: { workflowExecution: { runId: 'run-1' } } }),
  },
}));

const activity = (report: unknown, sweep: unknown = vi.fn()): PostActivity => {
  const none = {} as any;
  return new PostActivity(
    { searchForMissingThreeHoursPosts: async (): Promise<never[]> => [] } as any,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    { report } as any,
    { sweep } as any
  );
};

describe('failure report activity', () => {
  it('names the run and does not wait for the alert', async () => {
    const report = vi.fn(async () => ({
      sending: new Promise(() => undefined),
    }));
    const data = {
      organizationId: 'org',
      postId: 'p1',
      outcome: 'UNKNOWN',
      reason: 'unconfirmed',
    } as const;

    await expect(
      activity(report).reportPostFailure(data)
    ).resolves.toBeUndefined();
    expect(report).toHaveBeenCalledWith(data, 'run-1_p1');
  });

  it('runs the warnings with the hourly search, never failing it', async () => {
    const sweep = vi.fn(async (): Promise<void> => {
      throw new Error('down');
    });

    await expect(
      activity(vi.fn(), sweep).searchForMissingThreeHoursPosts()
    ).resolves.toBeUndefined();
    expect(sweep).toHaveBeenCalled();
  });
});
