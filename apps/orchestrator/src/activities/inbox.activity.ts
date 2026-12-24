import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { InboxService } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.service';

// An activity can never change its parameters, so every one takes a single
// object of ids, never a token or a comment in the history
@Injectable()
@Activity()
export class InboxActivity {
  constructor(private _inboxService: InboxService) {}

  @ActivityMethod()
  async listInboxChannels({
    organizationId,
    cursor,
  }: {
    organizationId?: string;
    cursor?: string;
  }) {
    return this._inboxService.getSyncChannels(organizationId, cursor);
  }

  @ActivityMethod()
  async syncInboxChannel({
    integrationId,
    organizationId,
  }: {
    integrationId: string;
    organizationId: string;
  }) {
    return this._inboxService.syncChannel(organizationId, integrationId);
  }

  @ActivityMethod()
  async notifyInboxLeads({ organizationId }: { organizationId?: string }) {
    return this._inboxService.notifyLeads(organizationId);
  }

  @ActivityMethod()
  async purgeInbox() {
    return this._inboxService.purge();
  }
}
