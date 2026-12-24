import {
  Body,
  Controller,
  Get,
  HttpException,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Organization, Role, User } from '@prisma/client';
import { Request, Response } from 'express';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';
import { InviteTokenDto } from '@gitroom/nestjs-libraries/dtos/access/access.dto';
import { ThrottlerRealIpGuard } from '@gitroom/nestjs-libraries/throttler/throttler.provider';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { getCookieUrlFromDomain } from '@gitroom/helpers/subdomain/subdomain.management';

// The invite token is kept here between opening the link and using it, so it
// does not sit in the address bar or in scripts
export const INVITE_COOKIE = 'accessinvite';

export const inviteCookie = (response: Response, token: string) =>
  response.cookie(INVITE_COOKIE, token, {
    domain: getCookieUrlFromDomain(process.env.FRONTEND_URL!),
    ...(!process.env.NOT_SECURED
      ? {
          secure: true,
          httpOnly: true,
          sameSite: 'none',
        }
      : {}),
    expires: token
      ? new Date(Date.now() + 1000 * 60 * 60 * 24)
      : new Date(0),
  });

// open to people without an account
@ApiTags('Access')
@Controller('/access-invite')
export class AccessInviteController {
  constructor(private _accessService: AccessService) {}

  @UseGuards(ThrottlerRealIpGuard)
  @Throttle({ default: { limit: 30, ttl: 3600000 } })
  @Post('/open')
  async open(
    @Body() body: InviteTokenDto,
    @Res({ passthrough: true }) response: Response
  ) {
    const invite = await this._accessService.checkInvite(body.token);
    if (invite) {
      inviteCookie(response, body.token);
    }
    return { invite };
  }

  @UseGuards(ThrottlerRealIpGuard)
  @Throttle({ default: { limit: 120, ttl: 3600000 } })
  @Get('/pending')
  async pending(@Req() request: Request) {
    return {
      invite: await this._accessService.checkInvite(
        request.cookies?.[INVITE_COOKIE]
      ),
    };
  }
}

@ApiTags('Access')
@Controller('/user/access-invite')
export class AccessAcceptController {
  constructor(private _accessService: AccessService) {}

  @Post('/accept')
  async accept(
    @GetOrgFromRequest()
    organization: Organization & { users: { role: Role }[] },
    @GetUserFromRequest() user: User,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response
  ) {
    // checked here: the invite page has no billing dialog for a 402
    if (organization.users?.[0]?.role === 'USER') {
      throw new HttpException('Only an admin can accept an invitation', 403);
    }
    const result = await this._accessService.acceptInvite(
      request.cookies?.[INVITE_COOKIE],
      organization.id,
      user.id
    );
    inviteCookie(response, '');
    return result;
  }
}
