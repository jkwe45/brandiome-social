export interface PricingInnerInterface {
  current: string;
  // shown to people, the key stays the database value
  name: string;
  month_price: number;
  year_price: number;
  channel?: number;
  posts_per_month: number;
  // posts a month on platforms that charge us for every post (X)
  x_posts_per_month: number;
  team_members: boolean;
  community_features: boolean;
  featured_by_gitroom: boolean;
  ai: boolean;
  import_from_channels: boolean;
  image_generator?: boolean;
  image_generation_count: number;
  generate_videos: number;
  clipping_minutes: number;
  automation_runs: number; // comment automation runs a month, one run is one person answered on one post
  public_api: boolean;
  webhooks: number;
  autoPost: boolean;
  approvals: boolean; // links on which clients approve posts
  reports: boolean; // PDF reports with the agency's own logo
}
export interface PricingInterface {
  [key: string]: PricingInnerInterface;
}
// From this many posts a month a plan is shown and treated as unlimited
export const UNLIMITED_POSTS = 1000000;

// The plans that are sold. TEAM stays valid for old rows but is not offered
export const OFFERED_PLANS = ['FREE', 'STANDARD', 'PRO', 'ULTIMATE'];

export const pricing: PricingInterface = {
  FREE: {
    current: 'FREE',
    name: 'Free',
    month_price: 0,
    year_price: 0,
    channel: 1,
    posts_per_month: 30,
    x_posts_per_month: 0,
    image_generation_count: 0,
    team_members: false,
    ai: false,
    community_features: false,
    featured_by_gitroom: false,
    import_from_channels: false,
    image_generator: false,
    public_api: false,
    webhooks: 0,
    autoPost: false,
    approvals: false,
    reports: false,
    // videos and clipping cost us money per use, no plan includes them
    generate_videos: 0,
    clipping_minutes: 0,
    // automated outreach is against the rules of payment providers
    automation_runs: 0,
  },
  STANDARD: {
    current: 'STANDARD',
    name: 'Start',
    month_price: 9,
    year_price: 90,
    channel: 5,
    posts_per_month: UNLIMITED_POSTS,
    x_posts_per_month: 10,
    image_generation_count: 10,
    team_members: false,
    ai: true,
    community_features: false,
    featured_by_gitroom: false,
    import_from_channels: true,
    image_generator: true,
    public_api: true,
    webhooks: 2,
    autoPost: true,
    approvals: true,
    reports: true,
    // videos and clipping cost us money per use, no plan includes them
    generate_videos: 0,
    clipping_minutes: 0,
    // automated outreach is against the rules of payment providers
    automation_runs: 0,
  },
  TEAM: {
    current: 'TEAM',
    name: 'Team',
    month_price: 29,
    year_price: 290,
    channel: 10,
    posts_per_month: UNLIMITED_POSTS,
    x_posts_per_month: 30,
    image_generation_count: 50,
    team_members: true,
    ai: true,
    community_features: true,
    featured_by_gitroom: true,
    import_from_channels: true,
    image_generator: true,
    public_api: true,
    webhooks: 10,
    autoPost: true,
    approvals: true,
    reports: true,
    // videos and clipping cost us money per use, no plan includes them
    generate_videos: 0,
    clipping_minutes: 0,
    // automated outreach is against the rules of payment providers
    automation_runs: 0,
  },
  PRO: {
    current: 'PRO',
    name: 'Pro',
    month_price: 19,
    year_price: 190,
    channel: 15,
    posts_per_month: UNLIMITED_POSTS,
    x_posts_per_month: 30,
    image_generation_count: 50,
    team_members: true,
    ai: true,
    community_features: true,
    featured_by_gitroom: true,
    import_from_channels: true,
    image_generator: true,
    public_api: true,
    webhooks: 10,
    autoPost: true,
    approvals: true,
    reports: true,
    // videos and clipping cost us money per use, no plan includes them
    generate_videos: 0,
    clipping_minutes: 0,
    // automated outreach is against the rules of payment providers
    automation_runs: 0,
  },
  ULTIMATE: {
    current: 'ULTIMATE',
    name: 'Agency',
    month_price: 39,
    year_price: 390,
    channel: 40,
    posts_per_month: UNLIMITED_POSTS,
    x_posts_per_month: 60,
    image_generation_count: 150,
    team_members: true,
    ai: true,
    community_features: true,
    featured_by_gitroom: true,
    import_from_channels: true,
    image_generator: true,
    public_api: true,
    webhooks: 40,
    autoPost: true,
    approvals: true,
    reports: true,
    // videos and clipping cost us money per use, no plan includes them
    generate_videos: 0,
    clipping_minutes: 0,
    // automated outreach is against the rules of payment providers
    automation_runs: 0,
  },
};
