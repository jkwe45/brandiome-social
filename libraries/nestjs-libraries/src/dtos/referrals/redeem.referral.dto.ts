import { IsIn, IsInt, Max, Min } from 'class-validator';
import { REFERRAL } from '@gitroom/helpers/utils/referral';
import {
  PAY_CURRENCIES,
  PayCurrency,
  SOLD_PLANS,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

export class RedeemReferralDto {
  @IsIn(SOLD_PLANS)
  plan: SoldPlan;

  @IsInt()
  @Min(1)
  @Max(REFERRAL.maxRedeemMonths)
  months: number;

  @IsIn(PAY_CURRENCIES)
  currency: PayCurrency;
}
