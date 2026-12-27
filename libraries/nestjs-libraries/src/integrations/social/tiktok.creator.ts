import {
  isPrivacyLevel,
  PrivacyLevel,
} from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/tiktok.rules';

// answers of creator_info that mean "not now", as opposed to a failed request
const CANNOT_POST = [
  'spam_risk_too_many_posts',
  'spam_risk_user_banned_from_posting',
  'reached_active_user_cap',
];

export type TikTokCreator =
  | { canPost: false; reason: string }
  | {
      canPost: true;
      nickname: string;
      username: string;
      avatar: string;
      privacyOptions: PrivacyLevel[];
      commentDisabled: boolean;
      duetDisabled: boolean;
      stitchDisabled: boolean;
      maxVideoDuration: number;
    };

export const mapCreatorInfo = (response: any): TikTokCreator => {
  const code = response?.error?.code;
  if (CANNOT_POST.includes(code)) {
    return { canPost: false, reason: code };
  }

  const data = response?.data;
  if (code !== 'ok' || !Array.isArray(data?.privacy_level_options)) {
    throw new Error(`TikTok creator info failed: ${code || 'no answer'}`);
  }

  return {
    canPost: true,
    nickname: data.creator_nickname || '',
    username: data.creator_username || '',
    avatar: data.creator_avatar_url || '',
    privacyOptions: data.privacy_level_options.filter(isPrivacyLevel),
    commentDisabled: !!data.comment_disabled,
    duetDisabled: !!data.duet_disabled,
    stitchDisabled: !!data.stitch_disabled,
    maxVideoDuration: Number(data.max_video_post_duration_sec) || 0,
  };
};
