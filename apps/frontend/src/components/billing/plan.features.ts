import type { PricingInnerInterface } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { UPSTREAM_AI_OPEN } from '@gitroom/helpers/utils/ai.closed';

export interface PlanFeatureFlags {
  // false hides what the server cannot do
  ai: boolean;
  x: boolean;
  pictureEditor: boolean;
  automations?: boolean;
}

export interface PlanFeature {
  key: string;
  // the English text, {{count}} takes the number
  text: string;
  count?: number;
}

type Plan = Partial<Omit<PricingInnerInterface, 'posts_per_month'>> & {
  posts_per_month?: number | null;
};

// more than this is shown as no limit
const UNLIMITED_FROM = 10000;

export const planFeatures = (
  plan: Plan,
  flags: PlanFeatureFlags
): PlanFeature[] => {
  const unlimitedPosts =
    plan.posts_per_month === null || plan.posts_per_month! > UNLIMITED_FROM;
  const rows: (PlanFeature | false)[] = [
    { key: 'plan_channels', text: '{{count}} channels', count: plan.channel },
    unlimitedPosts
      ? { key: 'plan_posts_unlimited', text: 'Unlimited posts' }
      : {
          key: 'plan_posts',
          text: '{{count}} posts a month',
          count: plan.posts_per_month!,
        },
    flags.x &&
      !!plan.x_posts_per_month && {
        key: 'plan_x_posts',
        text: '{{count}} X posts a month',
        count: plan.x_posts_per_month,
      },
    !!plan.team_members && { key: 'plan_team', text: 'Unlimited team members' },
    !!plan.autoPost && { key: 'plan_autopost', text: 'Autopost from RSS' },
    !!plan.public_api && { key: 'plan_api', text: 'API access' },
    flags.pictureEditor && {
      key: 'plan_picture_editor',
      text: 'Picture editor',
    },
    flags.ai &&
      !!plan.ai && { key: 'plan_ai_text', text: 'AI writing assistant' },
    flags.ai &&
      !!plan.image_generator && {
        key: 'plan_ai_images',
        text: '{{count}} AI images a month',
        count: plan.image_generation_count,
      },
    // AI video and clipping cannot be metered, they are closed
    UPSTREAM_AI_OPEN &&
      flags.ai &&
      !!plan.generate_videos && {
        key: 'plan_ai_videos',
        text: '{{count}} AI videos a month',
        count: plan.generate_videos,
      },
    UPSTREAM_AI_OPEN &&
      flags.ai &&
      !!plan.clipping_minutes && {
        key: 'plan_ai_clipping',
        text: '{{count}} minutes of AI video clipping a month',
        count: plan.clipping_minutes,
      },
    !!flags.automations &&
      !!plan.automation_runs && {
        key: 'plan_automation_runs',
        text: '{{count}} comment automation runs a month',
        count: plan.automation_runs,
      },
  ];
  return rows.filter((row): row is PlanFeature => !!row);
};
