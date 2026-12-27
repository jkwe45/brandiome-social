import { describe, expect, it, vi } from 'vitest';
import { PostsService } from './posts.service';

const setup = (opts: {
  state: string;
  validatesOnSchedule?: boolean;
  valid?: boolean;
}) => {
  const service = Object.create(PostsService.prototype);
  const changeState = vi.fn();
  service._postRepository = {
    getPostById: async () => ({
      id: 'p',
      state: opts.state,
      publishDate: new Date(),
      content: 'text',
      image: '[]',
      settings: '{}',
      integration: { id: 'i', providerIdentifier: 'x' },
    }),
    changeState,
  };
  service._limitsService = { assertDateChange: async () => {} };
  service._integrationManager = {
    getSocialIntegration: () => ({
      validatesOnSchedule: opts.validatesOnSchedule,
    }),
  };
  service.validatePosts = vi.fn(async () => [
    {
      name: 'Channel',
      valid: opts.valid ?? true,
      settingsError: 'choose privacy',
      errors: true,
    },
  ]);
  service.startWorkflow = async () => {};
  return { service: service as PostsService, changeState };
};

describe('scheduling a stored draft', () => {
  it('refuses a draft the channel cannot publish', async () => {
    const { service, changeState } = setup({
      state: 'DRAFT',
      validatesOnSchedule: true,
      valid: false,
    });
    await expect(
      service.changePostStatus('o', 'p', 'schedule')
    ).rejects.toThrow('choose privacy');
    expect(changeState).not.toHaveBeenCalled();
  });

  it('schedules a valid draft, and other channels as before', async () => {
    for (const validatesOnSchedule of [true, false]) {
      const { service, changeState } = setup({
        state: 'DRAFT',
        validatesOnSchedule,
        valid: validatesOnSchedule,
      });
      await service.changePostStatus('o', 'p', 'schedule');
      expect(changeState).toHaveBeenCalledWith('p', 'QUEUE');
    }
  });
});
