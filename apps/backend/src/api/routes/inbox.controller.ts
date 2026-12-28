import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { InboxService } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.service';
import {
  InboxDraftDto,
  InboxPostDto,
  InboxPostsDto,
  InboxReplyDto,
  InboxSettingsDto,
  InboxTranslateDto,
} from '@gitroom/nestjs-libraries/dtos/inbox/inbox.dto';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';

import { GetMemberScope } from '@gitroom/backend/services/auth/client-access/request.scope';
import { MemberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

@ApiTags('Inbox')
@Controller('/inbox')
export class InboxController {
  constructor(private _inboxService: InboxService) {}

  @Get('/posts')
  async posts(
    @GetOrgFromRequest() org: Organization,
    @Query() query: InboxPostsDto,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._inboxService.listPosts(org.id, query, scope);
  }

  @Get('/posts/comments')
  async post(
    @GetOrgFromRequest() org: Organization,
    @Query() query: InboxPostDto
  ) {
    return this._inboxService.getPost(
      org.id,
      query.integrationId,
      query.postId
    );
  }

  @Post('/posts/read')
  async markRead(
    @GetOrgFromRequest() org: Organization,
    @Body() body: InboxPostDto
  ) {
    return this._inboxService.markPostRead(
      org.id,
      body.integrationId,
      body.postId
    );
  }

  @Post('/posts/translate')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async translate(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: InboxTranslateDto
  ) {
    return this._inboxService.translatePost(
      org.id,
      body.integrationId,
      body.postId,
      user,
      body.interfaceLanguage
    );
  }

  @Get('/channels')
  async channels(
    @GetOrgFromRequest() org: Organization,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._inboxService.getChannels(org.id, scope);
  }

  @Post('/refresh')
  async refresh(@GetOrgFromRequest() org: Organization) {
    return this._inboxService.refresh(org.id);
  }

  @Get('/settings')
  async settings(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User
  ) {
    return this._inboxService.getSettings(org.id, user);
  }

  @Post('/settings')
  @CheckPolicies([AuthorizationActions.Create, Sections.ADMIN])
  async saveSettings(
    @GetOrgFromRequest() org: Organization,
    @Body() body: InboxSettingsDto
  ) {
    return this._inboxService.saveSettings(org.id, body);
  }

  @Post('/:id/resolve')
  async resolve(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._inboxService.resolve(org.id, id, true);
  }

  @Post('/:id/unresolve')
  async unresolve(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._inboxService.resolve(org.id, id, false);
  }

  @Post('/:id/like')
  async like(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._inboxService.like(org.id, id, true);
  }

  @Post('/:id/unlike')
  async unlike(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._inboxService.like(org.id, id, false);
  }

  @Post('/:id/reply')
  async reply(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: InboxReplyDto
  ) {
    return this._inboxService.reply(org.id, id, body);
  }

  @Post('/:id/draft')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async draft(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @GetUserFromRequest() user: User,
    @Body() body?: InboxDraftDto
  ) {
    return this._inboxService.draft(org.id, id, user, body?.interfaceLanguage);
  }
}
