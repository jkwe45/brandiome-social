import { describe, expect, it, vi } from 'vitest';
import { AccessActivity } from './access.activity';

describe('the hourly job', () => {
  it('makes missing rewards, and a failure waits for the next hour', async () => {
    const sync = vi.fn(async () => undefined);
    const activity = new AccessActivity(
      { endExpired: async () => 2 } as any,
      { remindEnding: async () => {} } as any,
      { sync } as any
    );
    expect(await activity.endExpiredAccess()).toBe(2);
    sync.mockRejectedValueOnce(new Error('down'));
    expect(await activity.endExpiredAccess()).toBe(2);
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
