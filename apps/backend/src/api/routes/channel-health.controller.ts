import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { ChannelHealthService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/channel.health.service';
import { FailureRetryService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/failure.retry.service';
import { TelegramLinkService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/telegram.link.service';
import { TelegramLinkDto } from '@gitroom/nestjs-libraries/dtos/channel-health/channel.health.dto';

import { GetMemberScope } from '@gitroom/backend/services/auth/client-access/request.scope';
import { MemberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

@ApiTags('Channel health')
@Controller('/channel-health')
export class ChannelHealthController {
  constructor(
    private _healthService: ChannelHealthService,
    private _retryService: FailureRetryService,
    private _linkService: TelegramLinkService
  ) {}

  @Get('/')
  channels(
    @GetOrgFromRequest() org: Organization,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._healthService.channels(org.id, scope);
  }

  @Get('/failures')
  failures(
    @GetOrgFromRequest() org: Organization,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._healthService.failures(org.id, scope);
  }

  @Post('/failures/:id/retry')
  retry(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id') id: string
  ) {
    return this._retryService.retry(org.id, id, user.id);
  }

  @Get('/telegram')
  telegram(@GetUserFromRequest() user: User) {
    return this._linkService.status(user.id);
  }

  @Post('/telegram/link')
  link(@GetUserFromRequest() user: User, @Body() body: TelegramLinkDto) {
    return this._linkService.createLink(user.id, body.language);
  }

  @Delete('/telegram')
  unlink(@GetUserFromRequest() user: User) {
    return this._linkService.unlink(user.id);
  }

  @Post('/telegram/test')
  test(@GetUserFromRequest() user: User) {
    return this._linkService.test(user.id);
  }
}
