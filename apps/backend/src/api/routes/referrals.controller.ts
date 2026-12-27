import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import {
  referralsMode,
  referralsVisible,
} from '@gitroom/helpers/utils/referral';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { ReferralService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.service';
import { RedeemReferralDto } from '@gitroom/nestjs-libraries/dtos/referrals/redeem.referral.dto';

const assertOn = () => {
  if (referralsMode() === 'off') {
    throw new HttpException('Not found', 404);
  }
};

// The programme of the signed-in organization, for its owner and admins
@ApiTags('Referrals')
@Controller('/referrals')
export class ReferralsController {
  constructor(private _referralService: ReferralService) {}

  private assertMay(user: User, org: Organization) {
    assertOn();
    // @ts-ignore
    if (!referralsVisible(user, org?.users?.[0]?.role)) {
      throw new HttpException('Forbidden', 403);
    }
  }

  @Get('/')
  dashboard(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Headers('host') host?: string
  ) {
    this.assertMay(user, org);
    return this._referralService.dashboard(org.id, host);
  }

  @Post('/redeem')
  redeem(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: RedeemReferralDto
  ) {
    this.assertMay(user, org);
    return this._referralService.redeem(org.id, user.id, body);
  }
}

// asked by the web server when somebody opens a partner's link
@ApiTags('Public')
@Controller('/public/referrals')
export class PublicReferralsController {
  constructor(private _referralService: ReferralService) {}

  @Get('/:code')
  async check(@Param('code') code: string) {
    assertOn();
    return { valid: await this._referralService.isKnown(code) };
  }
}
