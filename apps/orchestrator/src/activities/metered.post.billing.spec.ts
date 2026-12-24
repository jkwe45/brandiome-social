import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishedWithError } from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { PostActivity } from './post.activity';

vi.mock('@temporalio/activity', async (original) => ({
  ...(await original<any>()),
  Context: {
    current: () => ({ info: { workflowExecution: { runId: 'run1' } } }),
  },
}));

const integration = {
  providerIdentifier: 'x',
  organizationId: 'org',
} as any;
const posts = [{ id: 'a' }, { id: 'b' }] as any[];

describe('publishing on a platform that charges per post', () => {
  const limits = {
    reserveMeteredPost: vi.fn(async () => true),
    releaseMeteredPost: vi.fn(async () => undefined),
  };
  const manager = {
    getSocialIntegration: (name: string) =>
      name === 'x' ? { meteredPosts: { plugs: [] } } : {},
  };
  const activity = new (PostActivity as any)(
    ...Array.from({ length: 20 }, () => ({}))
  ) as any;
  activity._integrationManager = manager;
  activity._limitsService = limits;
  const run = (publish: () => Promise<unknown>, channel = integration) =>
    activity.withinMeteredLimit(channel, posts, publish);

  beforeEach(() => {
    process.env.BILLING_ENABLED = 'true';
    vi.clearAllMocks();
  });

  it('counts every post before it is sent, keyed by post and run', async () => {
    const publish = vi.fn(async () => 'sent');
    expect(await run(publish)).toBe('sent');
    expect(limits.reserveMeteredPost.mock.calls).toEqual([
      ['org', 'a_run1'],
      ['org', 'b_run1'],
    ]);
    expect(limits.releaseMeteredPost).not.toHaveBeenCalled();
  });

  it('sends nothing over the limit and gives back what it had counted', async () => {
    limits.reserveMeteredPost
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const publish = vi.fn(async () => 'sent');

    await expect(run(publish)).rejects.toMatchObject({ type: 'bad_body' });
    expect(publish).not.toHaveBeenCalled();
    expect(limits.releaseMeteredPost.mock.calls).toEqual([['org', 'a_run1']]);
  });

  it('gives the count back when sending failed, not when the post is out', async () => {
    await expect(
      run(async () => {
        throw new Error('refused');
      })
    ).rejects.toThrow('refused');
    expect(limits.releaseMeteredPost).toHaveBeenCalledTimes(2);

    limits.releaseMeteredPost.mockClear();
    const out = Object.create(PublishedWithError.prototype);
    await expect(
      run(async () => {
        throw out;
      })
    ).rejects.toBe(out);
    expect(limits.releaseMeteredPost).not.toHaveBeenCalled();
  });

  it('counts nothing for other platforms or with billing off', async () => {
    await run(async () => 1, { ...integration, providerIdentifier: 'youtube' });
    delete process.env.BILLING_ENABLED;
    await run(async () => 1);
    expect(limits.reserveMeteredPost).not.toHaveBeenCalled();
  });
});
