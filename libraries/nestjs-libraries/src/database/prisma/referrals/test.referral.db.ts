// The real referral services over the throwaway database
import { paymentSetup } from '../payment-orders/test.payment.db';
import { ReferralRepository } from './referral.repository';
import { ReferralService } from './referral.service';
import { ReferralRewardService } from './referral.reward.service';

export const referralSetup = () => {
  const ctx = paymentSetup(process.env.REFERRALS_TEST_DATABASE_URL);
  const model = { model: ctx.prisma } as any;
  const repository = new ReferralRepository(
    model,
    model,
    model,
    model,
    model,
    model,
    model
  );
  const rewards = new ReferralRewardService(repository);
  return {
    ...ctx,
    repository,
    rewards,
    referrals: new ReferralService(
      repository,
      rewards,
      ctx.orders,
      ctx.limits,
      ctx.access
    ),
  };
};
