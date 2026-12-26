import { describe, expect, it } from 'vitest';
import {
  accessRequest,
  accessSummary,
  filterClients,
  initialAccess,
  inviteBody,
  isPageDenied,
  isSettingsTabDenied,
  seesNothing,
  toggleClient,
} from './access.utils';

const clients = [
  { id: 'a', name: 'Ромашка' },
  { id: 'b', name: 'Acme' },
];

describe('accessSummary', () => {
  it('gives admins and owners full access whatever is stored', () => {
    expect(accessSummary({ role: 'ADMIN', limited: true })).toEqual({
      kind: 'full',
    });
    expect(accessSummary({ role: 'SUPERADMIN' })).toEqual({ kind: 'full' });
  });

  it('says all clients for a user without a limit', () => {
    expect(accessSummary({ role: 'USER' })).toEqual({ kind: 'all' });
    expect(accessSummary({ role: 'USER', limited: false, clients })).toEqual({
      kind: 'all',
    });
  });

  it('lists the client names of a limited user', () => {
    expect(accessSummary({ role: 'USER', limited: true, clients })).toEqual({
      kind: 'clients',
      names: ['Ромашка', 'Acme'],
    });
  });

  it('says nothing for a limited user without clients', () => {
    expect(accessSummary({ role: 'USER', limited: true, clients: [] })).toEqual(
      { kind: 'none' }
    );
    expect(accessSummary({ role: 'USER', limited: true })).toEqual({
      kind: 'none',
    });
  });
});

describe('initialAccess', () => {
  it('takes the stored limit of a member', () => {
    expect(initialAccess({ limited: true, clients })).toEqual({
      limited: true,
      clientIds: ['a', 'b'],
    });
    expect(initialAccess()).toEqual({ limited: false, clientIds: [] });
  });
});

describe('toggleClient', () => {
  it('adds and removes without changing the list it got', () => {
    const ids = ['a'];
    expect(toggleClient(ids, 'b')).toEqual(['a', 'b']);
    expect(toggleClient(ids, 'a')).toEqual([]);
    expect(ids).toEqual(['a']);
  });
});

describe('filterClients', () => {
  it('searches by name ignoring case and outer spaces', () => {
    expect(filterClients(clients, '  РОМ ')).toEqual([clients[0]]);
    expect(filterClients(clients, 'ac')).toEqual([clients[1]]);
    expect(filterClients(clients, '')).toEqual(clients);
    expect(filterClients(clients, 'zzz')).toEqual([]);
  });
});

describe('accessRequest', () => {
  it('sends no clients without a limit', () => {
    expect(
      accessRequest({ limited: false, clientIds: ['a'] }, clients)
    ).toEqual({ limited: false, clientIds: [] });
  });

  it('drops a client that is gone and keeps the limit', () => {
    expect(
      accessRequest({ limited: true, clientIds: ['a', 'gone'] }, clients)
    ).toEqual({ limited: true, clientIds: ['a'] });
  });

  it('keeps the choice while the list is unknown', () => {
    expect(accessRequest({ limited: true, clientIds: ['a'] })).toEqual({
      limited: true,
      clientIds: ['a'],
    });
  });
});

describe('seesNothing', () => {
  it('is true only for a limit without existing clients', () => {
    expect(seesNothing({ limited: true, clientIds: [] }, clients)).toBe(true);
    expect(seesNothing({ limited: true, clientIds: ['gone'] }, clients)).toBe(
      true
    );
    expect(seesNothing({ limited: true, clientIds: ['a'] }, clients)).toBe(
      false
    );
    expect(seesNothing({ limited: false, clientIds: [] }, clients)).toBe(false);
  });
});

describe('inviteBody', () => {
  const values = { email: 'x@example.com', role: 'USER', sendEmail: true };
  const limit = { limited: true, clientIds: ['a'] };

  it('adds the limit to an invitation of a user', () => {
    expect(inviteBody(values, limit, clients)).toEqual({
      ...values,
      limited: true,
      clientIds: ['a'],
    });
  });

  it('leaves the invitation as before for another role or no limit', () => {
    const admin = { ...values, role: 'ADMIN' };
    expect(inviteBody(admin, limit, clients)).toEqual(admin);
    expect(
      inviteBody(values, { limited: false, clientIds: ['a'] }, clients)
    ).toEqual(values);
  });
});

describe('isPageDenied', () => {
  it('closes the pages a limited member cannot use', () => {
    ['/agents', '/agents/new', '/automations', '/billing', '/third-party']
      .concat('/billing/lifetime')
      .forEach((path) => expect(isPageDenied(path)).toBe(true));
  });

  it('keeps the rest open', () => {
    [
      '/launches',
      '/inbox',
      '/approvals',
      '/channel-health',
      '/analytics',
      '/media',
      '/settings',
      '/plugs',
      '/billing-help',
    ].forEach((path) => expect(isPageDenied(path)).toBe(false));
  });
});

describe('isSettingsTabDenied', () => {
  it('keeps only own settings and plugs', () => {
    [
      'agents',
      'teams',
      'webhooks',
      'autopost',
      'sets',
      'signatures',
      'integrations',
      'apps',
    ].forEach((tab) => expect(isSettingsTabDenied(tab)).toBe(true));
    expect(isSettingsTabDenied('global_settings')).toBe(false);
    expect(isSettingsTabDenied('plugs')).toBe(false);
  });
});
