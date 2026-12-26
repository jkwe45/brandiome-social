// What leaves the workspace by itself: emails and Telegram alerts
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.ALERTS_TEST_DATABASE_URL = process.env.ACCESS_TEST_DATABASE_URL;
  process.env.TELEGRAM_ALERTS_TOKEN = 'alerts-token';
});

import {
  Context as Alerts,
  fakeTelegram,
  setup as setupAlerts,
} from '../channel-health/test.alerts.db';
import { NotificationService } from '../notifications/notification.service';
import { OrganizationRepository } from '../organizations/organization.repository';
import { databaseUrl } from './test.access.db';

describe.skipIf(!databaseUrl)('mail and alerts of a limited member', () => {
  let alerts: Alerts;
  let telegram: ReturnType<typeof fakeTelegram>;
  let organizations: OrganizationRepository;

  beforeAll(() => {
    alerts = setupAlerts();
    const model = { model: alerts.prisma } as any;
    organizations = new OrganizationRepository(model, model, model, model);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await alerts.prisma.$disconnect();
  });

  // the owner of createOrg plus a member limited to one of its two channels
  const workspace = async () => {
    telegram = fakeTelegram();
    const org = await alerts.createOrg();
    const client = await alerts.prisma.customer.create({
      data: { orgId: org.id, name: `${org.id}-client` },
    });
    await alerts.prisma.integration.update({
      where: { id: org.channel },
      data: { customerId: client.id },
    });
    const other = await alerts.addChannel(org.id);
    const chatId = `${Math.floor(Math.random() * 1e12)}`;
    const member = await alerts.addUser(org.id, chatId);
    await alerts.prisma.userOrganization.update({
      where: {
        userId_organizationId: { userId: member, organizationId: org.id },
      },
      data: { limited: true, clients: { create: { customerId: client.id } } },
    });
    return { org, other, member, memberChat: chatId, clientId: client.id };
  };

  it('skips limited members in organization-wide mail', async () => {
    const { org, member } = await workspace();
    const sendEmail = vi.fn(async () => undefined);
    const service = new NotificationService(
      {} as any,
      { sendEmail, hasProvider: () => true } as any,
      organizations,
      {} as any
    );

    await service.sendEmailsToOrg(org.id, 'subject', 'message', 'info');

    const sent = sendEmail.mock.calls.map((call: unknown[]) => call[0]);
    expect(sent).toEqual([`${org.user}@example.com`]);
    expect(sent).not.toContain(`${member}@example.com`);
  });

  it('mails an unlimited member and an admin with a stale flag', async () => {
    const { org, member } = await workspace();
    await alerts.prisma.userOrganization.update({
      where: {
        userId_organizationId: { userId: member, organizationId: org.id },
      },
      data: { role: 'ADMIN' },
    });

    const found = await organizations.getAllUsersOrgs(org.id);
    expect(found!.users).toHaveLength(2);
  });

  it('alerts a limited member only about channels in scope', async () => {
    const { org, other, memberChat } = await workspace();
    const chats = async (integrationId?: string) =>
      (await alerts.delivery.recipients(org.id, integrationId))
        .map((r) => r.chatId)
        .sort();

    expect(await chats(org.channel)).toEqual([org.chatId, memberChat].sort());
    expect(await chats(other)).toEqual([org.chatId]);
    expect(await chats()).toEqual([org.chatId]);

    await alerts.failed(org, {}, { integrationId: other });
    expect(telegram.messages(memberChat)).toEqual([]);
    expect(telegram.messages(org.chatId)).toHaveLength(1);
  });

  const tap = (chat: string, failureId: string) =>
    alerts.updates.handle({
      callback_query: {
        id: 'tap',
        from: { id: +chat, language_code: 'en' },
        message: { message_id: 1, chat: { id: +chat, type: 'private' } },
        data: `retry:${failureId}`,
      },
    });
  const state = async (postId: string) => (await alerts.postOf(postId))?.state;

  it('retries for a member whose scope has the channel', async () => {
    const { org, memberChat } = await workspace();
    const { postId, failure } = await alerts.failed(org);

    await tap(memberChat, failure.id);

    expect(await state(postId)).toBe('QUEUE');
  });

  it('checks the scope at the moment of the tap', async () => {
    const { org, member, memberChat } = await workspace();
    const { postId, failure } = await alerts.failed(org);
    await alerts.prisma.memberClient.deleteMany({
      where: { member: { userId: member } },
    });

    await tap(memberChat, failure.id);

    expect(await state(postId)).toBe('ERROR');
    expect(alerts.startWorkflow).not.toHaveBeenCalledWith(
      expect.anything(),
      postId,
      expect.anything(),
      expect.anything()
    );
  });

  it('refuses the retry of a post moved out of the scope', async () => {
    const { org, other, memberChat } = await workspace();
    const { postId, failure } = await alerts.failed(org);
    await alerts.prisma.post.update({
      where: { id: postId },
      data: { integrationId: other },
    });

    await tap(memberChat, failure.id);

    expect(await state(postId)).toBe('ERROR');
  });
});
