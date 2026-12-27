'use client';

import { createContext, FC, ReactNode, useContext } from 'react';
import { User } from '@prisma/client';
import {
  pricing,
  PricingInnerInterface,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import type { Limits } from '@gitroom/nestjs-libraries/database/prisma/access/limits';
export const UserContext = createContext<
  | undefined
  | (User & {
      orgId: string;
      orgName: string;
      tier: PricingInnerInterface;
      publicApi: string;
      role: 'USER' | 'ADMIN' | 'SUPERADMIN';
      totalChannels: number;
      isLifetime?: boolean;
      admin?: boolean;
      impersonate: boolean;
      allowTrial: boolean;
      isTrailing: boolean;
      streakSince: string | null;
      limited?: boolean;
      referrals?: boolean;
      referralsAdmin?: boolean;
    })
>(undefined);
// the plan of the organization, with what a grant or the edited free plan add
const tierOf = (
  tier: keyof typeof pricing,
  limits?: Limits
): PricingInnerInterface => {
  if (!limits) {
    // without billing everything is open
    return tier === 'ULTIMATE'
      ? { ...pricing[tier], webhooks: 10000 }
      : pricing[tier];
  }
  return {
    ...pricing[tier],
    channel: limits.channels,
    posts_per_month: limits.postsPerMonth ?? Number.MAX_SAFE_INTEGER,
    x_posts_per_month: limits.xPosts,
    team_members: limits.teamMembers,
    ai: limits.textAi,
    image_generator: limits.aiImages > 0,
    image_generation_count: limits.aiImages,
    public_api: limits.publicApi,
    webhooks: limits.webhooks,
    autoPost: limits.autoPost,
    automation_runs: limits.automationRuns,
  };
};
export const ContextWrapper: FC<{
  user: User & {
    orgId: string;
    tier: 'FREE' | 'STANDARD' | 'PRO' | 'ULTIMATE' | 'TEAM';
    role: 'USER' | 'ADMIN' | 'SUPERADMIN';
    publicApi: string;
    totalChannels: number;
    // the effective limits, sent only while billing is on
    limits?: Limits;
  };
  children: ReactNode;
}> = ({ user, children }) => {
  const values = user
    ? {
        ...user,
        tier: tierOf(user.tier, user.limits),
      }
    : ({} as any);
  return <UserContext.Provider value={values}>{children}</UserContext.Provider>;
};
export const useUser = () => useContext(UserContext);
