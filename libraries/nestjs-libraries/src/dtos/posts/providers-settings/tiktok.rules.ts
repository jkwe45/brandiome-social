// What TikTok's Content Sharing Guidelines require of a post, without any
// dependency: the server and the posting screen read the same rules

export const PRIVACY_LEVELS = [
  'PUBLIC_TO_EVERYONE',
  'MUTUAL_FOLLOW_FRIENDS',
  'FOLLOWER_OF_CREATOR',
  'SELF_ONLY',
] as const;

export type PrivacyLevel = (typeof PRIVACY_LEVELS)[number];

export const TIKTOK_MESSAGES = {
  privacy:
    'Choose who can see this TikTok post (privacy_level). There is no default.',
  commercial:
    'You need to indicate if your content promotes yourself, a third party, or both.',
  brandedPrivate: 'Branded content visibility cannot be set to private.',
  businessVideo:
    'TikTok Business cannot limit who sees a video: it is published with the default privacy of the account. Choose "Public to everyone", or publish it in the TikTok app.',
};

export interface TikTokChoices {
  content_posting_method?: string;
  privacy_level?: string;
  disclose?: boolean;
  brand_content_toggle?: boolean;
  brand_organic_toggle?: boolean;
}

// only an explicit UPLOAD goes to the inbox, anything else publishes
export const isDirectPost = (settings: TikTokChoices) =>
  settings?.content_posting_method !== 'UPLOAD';

export const isPrivacyLevel = (value: unknown): value is PrivacyLevel =>
  PRIVACY_LEVELS.includes(value as PrivacyLevel);

export const commercialProblem = (
  settings: TikTokChoices
): 'commercial' | 'branded_private' | undefined => {
  if (!isDirectPost(settings)) {
    return undefined;
  }

  if (
    settings.disclose &&
    !settings.brand_content_toggle &&
    !settings.brand_organic_toggle
  ) {
    return 'commercial';
  }

  if (settings.brand_content_toggle && settings.privacy_level === 'SELF_ONLY') {
    return 'branded_private';
  }

  return undefined;
};

export const commercialLabel = (
  settings: TikTokChoices
): 'paid' | 'promotional' | undefined =>
  settings.brand_content_toggle
    ? 'paid'
    : settings.brand_organic_toggle
    ? 'promotional'
    : undefined;

export const consentKind = (settings: TikTokChoices): 'branded' | 'music' =>
  settings.brand_content_toggle ? 'branded' : 'music';

export type PublishBlock =
  | 'loading'
  | 'failed'
  | 'cannot_post'
  | 'too_long'
  | 'commercial'
  | 'branded_private'
  | 'privacy_unavailable';

export const publishBlock = (input: {
  settings: TikTokChoices;
  // the Content Posting API answers who may post what, Business does not
  needsCreator: boolean;
  creator?: {
    canPost: boolean;
    privacyOptions?: string[];
    maxVideoDuration?: number;
  };
  failed: boolean;
  // seconds of the video: null while it is read, undefined without one or when
  // the browser can't tell
  duration?: number | null;
}): PublishBlock | undefined => {
  const { settings, needsCreator, creator, failed, duration } = input;
  if (!isDirectPost(settings)) {
    return undefined;
  }

  if (needsCreator) {
    if (failed) {
      return 'failed';
    }
    if (!creator) {
      return 'loading';
    }
    if (!creator.canPost) {
      return 'cannot_post';
    }
    if (duration === null) {
      return 'loading';
    }
    if (
      duration &&
      creator.maxVideoDuration &&
      duration > creator.maxVideoDuration
    ) {
      return 'too_long';
    }
    if (
      settings.privacy_level &&
      !creator.privacyOptions?.includes(settings.privacy_level)
    ) {
      return 'privacy_unavailable';
    }
  }

  return commercialProblem(settings);
};
