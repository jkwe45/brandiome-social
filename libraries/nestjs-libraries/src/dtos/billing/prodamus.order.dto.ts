import { IsIn } from 'class-validator';
import {
  PAY_CURRENCIES,
  PayCurrency,
  PLAN_PERIODS,
  PlanPeriod,
  SOLD_PLANS,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

// no price: the server has its own
export class ProdamusOrderDto {
  @IsIn(SOLD_PLANS)
  plan: SoldPlan;

  @IsIn(PLAN_PERIODS)
  period: PlanPeriod;

  @IsIn(PAY_CURRENCIES)
  currency: PayCurrency;

  @IsIn(['ru', 'en'])
  language: 'ru' | 'en';
}
