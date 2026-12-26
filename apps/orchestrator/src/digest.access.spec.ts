// The streak and digest workflows mail whoever this activity returns
import { describe, expect, it, vi } from 'vitest';
import { EmailActivity } from './activities/email.activity';

const member = (
  id: string,
  role: string,
  limited: boolean,
  clients: unknown[] = []
) => ({ role, limited, clients, user: { id, email: `${id}@example.com` } });

describe('organization mail from the orchestrator', () => {
  it('leaves limited members out and everybody else in', async () => {
    const getTeam = vi.fn(async () => ({
      users: [
        member('owner', 'SUPERADMIN', false),
        member('admin', 'ADMIN', false),
        member('free', 'USER', false),
        member('limited', 'USER', true, [{ id: 'c', name: 'c' }]),
      ],
    }));
    const activity = new EmailActivity(
      {} as any,
      { getTeam } as any,
      {} as any
    );

    const team = await activity.getUserOrgs('org');

    expect(team!.users.map((u) => u.user.id)).toEqual([
      'owner',
      'admin',
      'free',
    ]);
  });
});
