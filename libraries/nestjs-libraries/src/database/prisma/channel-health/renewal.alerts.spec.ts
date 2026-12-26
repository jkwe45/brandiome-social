import { describe, expect, it } from 'vitest';
import { socialIntegrationList } from '../../../integrations/integration.manager';
import { BadBody } from '../../../integrations/social.abstract';
import { cannotRenew } from './failure.view';

const CANNOT = [
  'bluesky',
  'devto',
  'facebook',
  'hashnode',
  'instagram',
  'lemmy',
  'listmonk',
  'mastodon',
  'medium',
  'mewe',
  'moltbook',
  'nostr',
  'skool',
  'slack',
  'telegram',
  'wordpress',
  'wrapcast',
];

describe('access renewal', () => {
  it('knows the providers that cannot get a new token', () => {
    expect(
      socialIntegrationList
        .filter((p) => p.tokenCannotBeRenewed)
        .map((p) => p.identifier)
        .sort()
    ).toEqual(CANNOT);
  });

  it.each(CANNOT)('%s indeed returns no token', async (identifier) => {
    const provider = socialIntegrationList.find(
      (p) => p.identifier === identifier
    )!;
    expect((await provider.refreshToken('t')).accessToken).toBe('');
  });

  it('needs a stored refresh token to renew', () => {
    expect(cannotRenew({}, { refreshToken: 'r' })).toBe(false);
    expect(cannotRenew({}, { refreshToken: '' })).toBe(true);
    expect(cannotRenew(undefined, { refreshToken: null })).toBe(false);
  });

  it('marks a refusal that does not prove anything', () => {
    const sure = new BadBody('x', '{}', '{}', 'no');
    const unsure = new BadBody('x', '{}', '{}', 'no', true);

    expect(sure.details![0]).not.toHaveProperty('unconfirmed');
    expect(unsure.details![0]).toHaveProperty('unconfirmed', true);
  });
});
