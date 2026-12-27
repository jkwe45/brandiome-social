import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { ReferralService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.service';
import { ReferralRewardService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.reward.service';
import { assertSuperAdmin } from '@gitroom/backend/services/auth/assert.super.admin';

// Works with the programme off too: a refund must be recorded at any time
@ApiTags('Admin')
@Controller('/admin/referrals')
export class AdminReferralsController {
  constructor(
    private _referralService: ReferralService,
    private _rewardService: ReferralRewardService
  ) {}

  @Get('/partners')
  partners(@GetUserFromRequest() user: User, @Query('page') page?: string) {
    assertSuperAdmin(user);
    return this._referralService.partners(
      Math.min(Math.max(Math.floor(Number(page)) || 0, 0), 10000)
    );
  }

  @Get('/partners/:id')
  partner(@GetUserFromRequest() user: User, @Param('id') id: string) {
    assertSuperAdmin(user);
    return this._referralService.partner(id);
  }

  @Post('/partners/:id/disable')
  disable(@GetUserFromRequest() user: User, @Param('id') id: string) {
    assertSuperAdmin(user);
    return this._referralService.disable(id, user.id);
  }

  @Post('/orders/:orderId/refund')
  refund(@GetUserFromRequest() user: User, @Param('orderId') orderId: string) {
    assertSuperAdmin(user);
    return this._rewardService.refund(orderId, user.id);
  }
}
