import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { InboxService } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.service';
import {
  InboxListDto,
  InboxReplyDto,
} from '@gitroom/nestjs-libraries/dtos/inbox/inbox.dto';

@ApiTags('Inbox')
@Controller('/inbox')
export class InboxController {
  constructor(private _inboxService: InboxService) {}

  @Get('/')
  async list(
    @GetOrgFromRequest() org: Organization,
    @Query() query: InboxListDto
  ) {
    return this._inboxService.list(org.id, query);
  }

  @Get('/channels')
  async channels(@GetOrgFromRequest() org: Organization) {
    return this._inboxService.getChannels(org.id);
  }

  @Post('/refresh')
  async refresh(@GetOrgFromRequest() org: Organization) {
    return this._inboxService.refresh(org.id);
  }

  @Get('/:id')
  async conversation(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._inboxService.getConversation(org.id, id);
  }

  @Post('/:id/read')
  async markRead(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._inboxService.markRead(org.id, id);
  }

  @Post('/:id/reply')
  async reply(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: InboxReplyDto
  ) {
    return this._inboxService.reply(org.id, id, body);
  }
}
