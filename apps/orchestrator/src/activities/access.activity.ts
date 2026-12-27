import { Injectable, Logger } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';
import { ReferralRewardService } from '@gitroom/nestjs-libraries/database/prisma/referrals/referral.reward.service';
import { PaymentReminderService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.reminder.service';

@Injectable()
@Activity()
export class AccessActivity {
  constructor(
    private _accessService: AccessService,
    private _paymentReminderService: PaymentReminderService,
    private _referralRewardService: ReferralRewardService
  ) {}

  @ActivityMethod()
  async endExpiredAccess() {
    const ended = await this._accessService.endExpired();
    // here and not as an activity of its own: running workflows must not get
    // a new step. A failure waits for the next hour
    try {
      await this._paymentReminderService.remindEnding();
    } catch (err) {
      new Logger(AccessActivity.name).error('Could not send plan reminders');
    }
    try {
      await this._referralRewardService.sync();
    } catch (err) {
      new Logger(AccessActivity.name).error('Could not make referral rewards');
    }
    return ended;
  }
}
