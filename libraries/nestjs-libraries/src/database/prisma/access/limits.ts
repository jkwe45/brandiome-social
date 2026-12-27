import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  pricing,
  UNLIMITED_POSTS,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';

dayjs.extend(utc);

export type PlanTier = 'FREE' | 'STANDARD' | 'TEAM' | 'PRO' | 'ULTIMATE';

const RANK: PlanTier[] = ['FREE', 'STANDARD', 'TEAM', 'PRO', 'ULTIMATE'];

export interface FreeLimits {
  channels: number;
  postsPerMonth: number | null; // null = unlimited
  aiImages: number;
  xPosts: number;
  teamMembers: boolean;
}

// A free grant (GRANT) or a paid plan assigned by hand (PLAN). Neither is a
// subscription: no payment provider knows about them
export interface AccessRecord extends FreeLimits {
  type: 'GRANT' | 'PLAN';
  plan: PlanTier | null;
  textAi: boolean;
  expiresAt: Date | null;
  revokedAt: Date | null;
}

export interface Limits extends FreeLimits {
  plan: PlanTier;
  textAi: boolean;
  // AI text requests a month
  aiTexts: number;
  publicApi: boolean;
  webhooks: number;
  autoPost: boolean;
  aiVideos: number;
  clippingMinutes: number;
  // comment automation runs a month
  automationRuns: number;
}

export const isActiveAccess = (record: AccessRecord, now: Date) =>
  !record.revokedAt && (!record.expiresAt || record.expiresAt > now);

export const AI_TEXTS: Record<PlanTier, number> = {
  FREE: 0,
  STANDARD: 200,
  TEAM: 500,
  PRO: 600,
  ULTIMATE: 2000,
};

const planLimits = (tier: PlanTier, channels?: number): Limits => {
  const plan = pricing[tier];
  return {
    plan: tier,
    channels: channels || plan.channel || 0,
    postsPerMonth:
      plan.posts_per_month >= UNLIMITED_POSTS ? null : plan.posts_per_month,
    aiImages: plan.image_generation_count,
    xPosts: plan.x_posts_per_month,
    teamMembers: plan.team_members,
    textAi: plan.ai,
    aiTexts: AI_TEXTS[tier],
    publicApi: plan.public_api,
    webhooks: plan.webhooks,
    autoPost: plan.autoPost,
    aiVideos: plan.generate_videos,
    clippingMinutes: plan.clipping_minutes,
    automationRuns: plan.automation_runs,
  };
};

export const defaultFreeLimits = (): FreeLimits => {
  const { channels, postsPerMonth, aiImages, xPosts, teamMembers } =
    planLimits('FREE');
  return { channels, postsPerMonth, aiImages, xPosts, teamMembers };
};

const higherPosts = (a: number | null, b: number | null) =>
  a === null || b === null ? null : Math.max(a, b);

const combine = (a: Limits, b: Limits): Limits => ({
  plan: RANK.indexOf(b.plan) > RANK.indexOf(a.plan) ? b.plan : a.plan,
  channels: Math.max(a.channels, b.channels),
  postsPerMonth: higherPosts(a.postsPerMonth, b.postsPerMonth),
  aiImages: Math.max(a.aiImages, b.aiImages),
  xPosts: Math.max(a.xPosts, b.xPosts),
  teamMembers: a.teamMembers || b.teamMembers,
  textAi: a.textAi || b.textAi,
  aiTexts: Math.max(a.aiTexts, b.aiTexts),
  publicApi: a.publicApi || b.publicApi,
  webhooks: Math.max(a.webhooks, b.webhooks),
  autoPost: a.autoPost || b.autoPost,
  aiVideos: Math.max(a.aiVideos, b.aiVideos),
  clippingMinutes: Math.max(a.clippingMinutes, b.clippingMinutes),
  automationRuns: Math.max(a.automationRuns, b.automationRuns),
});

// Effective limits: for each one the highest of the free plan, the
// subscription, the hand-assigned plan and the grant
export const resolveLimits = ({
  subscription,
  access,
  free,
  now,
}: {
  subscription?: {
    subscriptionTier: PlanTier;
    totalChannels: number;
    deletedAt?: Date | null;
  } | null;
  access: AccessRecord[];
  free?: FreeLimits | null;
  now: Date;
}): Limits => {
  const base: Limits = {
    ...planLimits('FREE'),
    ...(free || defaultFreeLimits()),
  };

  const sources = access
    .filter((record) => isActiveAccess(record, now))
    .map((record): Limits => {
      if (record.type === 'PLAN') {
        return planLimits(record.plan || 'FREE');
      }

      return {
        ...base,
        channels: record.channels,
        postsPerMonth: record.postsPerMonth,
        aiImages: record.aiImages,
        xPosts: record.xPosts,
        teamMembers: record.teamMembers,
        textAi: record.textAi,
        // grants are the agency's own clients
        automationRuns: pricing.PRO.automation_runs,
        aiTexts: record.textAi ? AI_TEXTS.PRO : base.aiTexts,
      };
    });

  if (subscription && !subscription.deletedAt) {
    sources.push(
      planLimits(subscription.subscriptionTier, subscription.totalChannels)
    );
  }

  return sources.reduce(combine, base);
};

// The monthly window, counted from the anchor, that holds the given moment
export const periodAt = (anchor: Date, at: Date) => {
  // in UTC: a local clock change must not move the window
  let start = dayjs.utc(anchor);
  while (!start.add(1, 'month').isAfter(at)) {
    start = start.add(1, 'month');
  }

  return { from: start.toDate(), to: start.add(1, 'month').toDate() };
};
