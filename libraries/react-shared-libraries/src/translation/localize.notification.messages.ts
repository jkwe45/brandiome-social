// Server texts a post error can end with (provider handleErrors and hand written
// throws) -> translation key. The English text is the translation's en value
export const NOTIFICATION_MESSAGES: Record<string, string> = {
  // Shared and workflow
  'Unknown Error': 'notification_msg_unknown',
  'We could not read the media for this post, so it was not published':
    'notification_msg_media_read_failed',
  'Could not determine the media size for upload':
    'notification_msg_media_size_unknown',
  'The media for this post is not in the upload directory, so it was not published':
    'notification_msg_media_outside_uploads',
  'Could not read the media for upload': 'notification_msg_media_unreadable',
  'The media storage did not return the requested byte range, please try again':
    'notification_msg_media_range',
  'The connection of this channel was not finished. Please finish connecting it and select the page or account to post to, then try again.':
    'notification_msg_channel_unfinished',
  // TikTok
  'Access token invalid, please re-authenticate your TikTok account':
    'notification_msg_tiktok_token',
  'Missing required permissions, please re-authenticate with all scopes':
    'notification_msg_tiktok_scopes',
  'Additional permissions required, please re-authenticate':
    'notification_msg_tiktok_permissions',
  'TikTok API rate limit exceeded, please try again later':
    'notification_msg_tiktok_rate_limit',
  'File format is invalid, please check video specifications':
    'notification_msg_tiktok_file_format',
  'In order to use the TikTok upload feature, you have to update your app to the latest version':
    'notification_msg_tiktok_old_app',
  'Video duration is invalid, please check video specifications':
    'notification_msg_tiktok_duration',
  'Video frame rate is invalid, please check video specifications':
    'notification_msg_tiktok_frame_rate',
  'Failed to pull video from URL, please check the URL':
    'notification_msg_tiktok_pull_video',
  'Failed to pull photo from URL, please check the URL':
    'notification_msg_tiktok_pull_photo',
  'Account banned from posting, please check TikTok account status':
    'notification_msg_tiktok_banned',
  'TikTok detected potential spam in the post text':
    'notification_msg_tiktok_spam_text',
  'TikTok says your daily post limit reached, please try again tomorrow':
    'notification_msg_tiktok_daily_posts',
  'TikTok limits pending posts to 5 within any 24-hour period. Please check your TikTok inbox in the TikTok mobile app and try again after 24 hours.':
    'notification_msg_tiktok_pending_limit',
  'TikTok detected potential spam': 'notification_msg_tiktok_spam',
  'TikTok daily user limit reached, please re-connect your account':
    'notification_msg_tiktok_daily_users',
  'App not approved for public posting, contact support':
    'notification_msg_tiktok_unaudited',
  'You have to upload the picture/video to Brandiome Social when sending a URL':
    'notification_msg_tiktok_upload_url',
  'Privacy level mismatch, please check privacy settings':
    'notification_msg_tiktok_privacy_mismatch',
  'Invalid file format or specifications not met':
    'notification_msg_tiktok_file_spec',
  'Invalid request parameters, please check content format':
    'notification_msg_tiktok_parameters',
  'There is a problem with TikTok servers, please try again later':
    'notification_msg_tiktok_server',
  'Media size not supported by TikTok: images up to 1080px on the shorter side, videos at least 360px on both sides':
    'notification_msg_tiktok_media_size',
  'TikTok API error, please try again': 'notification_msg_tiktok_api',
  'Failed to upload the video to TikTok':
    'notification_msg_tiktok_upload_failed',
  'TikTok refused to publish your post':
    'notification_msg_tiktok_refused_publish',
  'TikTok refused the post': 'notification_msg_tiktok_refused',
  'Choose who can see this TikTok post (privacy_level). There is no default.':
    'notification_msg_tiktok_privacy_required',
  'TikTok Business cannot limit who sees a video: it is published with the default privacy of the account. Choose "Public to everyone", or publish it in the TikTok app.':
    'notification_msg_tiktok_business_privacy',
  'TikTok daily user limit reached, please try again tomorrow':
    'notification_msg_tiktok_daily_users_tomorrow',
  'The media domain is not a verified URL property of the TikTok app':
    'notification_msg_tiktok_domain',
  'TikTok cancelled the upload, please try again':
    'notification_msg_tiktok_cancelled',
  'Could not load the TikTok business account':
    'notification_msg_tiktok_business_load',
  'Could not refresh the TikTok access token':
    'notification_msg_tiktok_business_refresh',
  'TikTok did not return an authorization code, the authorization was not completed':
    'notification_msg_tiktok_business_no_code',
  'Could not authenticate the TikTok business account':
    'notification_msg_tiktok_business_auth',
  // YouTube
  'The maximum allowed is 500 characters in total.':
    'notification_msg_youtube_too_long',
  'We have uploaded your video but we could not set the title. Title is too long.':
    'notification_msg_youtube_title_long',
  'Your video description is invalid, it may contain disallowed characters such as < or >.':
    'notification_msg_youtube_description',
  'The selected video category is invalid.':
    'notification_msg_youtube_category',
  'The scheduled publishing time is invalid.':
    'notification_msg_youtube_schedule',
  'The recording details for the video are invalid.':
    'notification_msg_youtube_recording',
  'The video game rating is invalid.': 'notification_msg_youtube_game_rating',
  'The video file name is invalid.': 'notification_msg_youtube_file_name',
  'We could not set the localized video details because no default language is set.':
    'notification_msg_youtube_localized',
  'Some of the video details are invalid, please review the title, description and tags.':
    'notification_msg_youtube_details',
  'The video file is missing or could not be read, please re-upload the video.':
    'notification_msg_youtube_file_missing',
  'We have uploaded your video but the thumbnail format is not supported, please use JPEG or PNG.':
    'notification_msg_youtube_thumb_format',
  'We have uploaded your video but the thumbnail image is too tall.':
    'notification_msg_youtube_thumb_tall',
  'We have uploaded your video but the thumbnail image is too wide.':
    'notification_msg_youtube_thumb_wide',
  "YouTube's daily upload quota is exhausted for today, please reschedule this post for a later time.":
    'notification_msg_youtube_quota',
  'You are sending requests too quickly, please wait a little while and try again.':
    'notification_msg_youtube_too_fast',
  'We have uploaded your video but we could not set the thumbnail. Thumbnail size is too large.':
    'notification_msg_youtube_thumb_size',
  'You have reached your daily upload limit, please try again tomorrow.':
    'notification_msg_youtube_daily_limit',
  'You have to link your youtube account to your google account first.':
    'notification_msg_youtube_link_google',
  "Your video was uploaded to YouTube successfully, but we could not set the thumbnail: custom thumbnails require a phone-verified YouTube channel. Verify your channel at youtube.com/verify, and set this video's thumbnail manually in YouTube Studio.":
    'notification_msg_youtube_thumb_unverified',
  'Token expired or invalid, please reconnect your YouTube account.':
    'notification_msg_youtube_token',
  'Please re-authenticate your YouTube account':
    'notification_msg_youtube_reauth',
  'Could not determine the video size for the YouTube upload':
    'notification_msg_youtube_size',
  'The upload session expired before the video was uploaded, please post again':
    'notification_msg_youtube_session',
  'Failed to check the video upload status': 'notification_msg_youtube_status',
  'Could not start the video upload, please try again':
    'notification_msg_youtube_start',
  'Failed to upload the video to YouTube':
    'notification_msg_youtube_upload_failed',
  'The video upload took too long, please try a smaller video':
    'notification_msg_youtube_too_slow',
  'because your organization\'s Google Workspace session policy invalidated its access. Ask your Google Workspace admin to mark Brandiome Social as a trusted app and turn on "Exempt trusted apps" (https://support.google.com/a/answer/9368756) to prevent this from happening again':
    'notification_msg_youtube_workspace',
  // Instagram
  'Instagram does not accept an audio volume of 0, please raise the audio volume or remove the audio':
    'notification_msg_instagram_volume',
  'An unknown error occurred, please try again later':
    'notification_msg_meta_unknown',
  "This account doesn't support Trial Reels":
    'notification_msg_instagram_trial_unsupported',
  'Instagram Trial Reel publish limit reached for this account, please try again later or publish the post as a regular Reel':
    'notification_msg_instagram_trial_limit',
  'Something is wrong with your connected user, please re-authenticate':
    'notification_msg_instagram_user',
  'Your Instagram account is not a business account, please convert it to a business account':
    'notification_msg_instagram_not_business',
  'Your Instagram session has been invalidated, this can happen after a password change or a security check by Instagram, please reconnect your channel':
    'notification_msg_instagram_session',
  'Instagram user is restricted': 'notification_msg_instagram_restricted',
  'Timeout downloading media, please try again':
    'notification_msg_instagram_timeout',
  'Media expired, please upload again': 'notification_msg_instagram_expired',
  'Failed to create media, please try again':
    'notification_msg_instagram_create',
  "Instagram failed to upload the video. If it exceeds Instagram's limits (300MB, 1920px width, 25Mbps bitrate), export a smaller version and try again":
    'notification_msg_instagram_upload_limits',
  'Media fetch failed, please try again': 'notification_msg_instagram_fetch',
  'Invalid thumbnail offset for video':
    'notification_msg_instagram_thumb_offset',
  'Unsupported video format': 'notification_msg_instagram_video_format',
  'Unknown media type': 'notification_msg_instagram_media_type',
  'Media not found, please upload again':
    'notification_msg_instagram_not_found',
  'Media builder expired, please try again':
    'notification_msg_instagram_builder',
  'Carousel validation failed': 'notification_msg_instagram_carousel',
  'Caption is too long': 'notification_msg_instagram_caption',
  'Product tag positions not supported for videos':
    'notification_msg_instagram_tags_video',
  'Product tag positions required for photos':
    'notification_msg_instagram_tags_photo',
  'Product tag validation failed': 'notification_msg_instagram_tags_invalid',
  'Too many product tags': 'notification_msg_instagram_tags_many',
  'Image is too large': 'notification_msg_instagram_image_large',
  'Unsupported image format': 'notification_msg_instagram_image_format',
  'Aspect ratio not supported, must be between 4:5 to 1.91:1':
    'notification_msg_instagram_ratio',
  'Page posting for today is limited, please try again tomorrow':
    'notification_msg_instagram_page_limit',
  'You have reached the maximum of 25 posts per day, allowed for your account':
    'notification_msg_instagram_daily_25',
  'Facebook rejected the post due to missing permissions. Make sure your Facebook account has full content access to the Page linked to this Instagram account, then reconnect the channel.':
    'notification_msg_instagram_page_permissions',
  'Not enough permissions to post': 'notification_msg_instagram_permissions',
  'Instagram requires you to log in at instagram.com and follow its instructions before posting can resume. After that, please reconnect this channel.':
    'notification_msg_instagram_login',
  'The account is missing some permissions to perform this action, please re-add the account and allow all permissions':
    'notification_msg_instagram_missing_permissions',
  'Invalid Instagram image resolution max: 1920x1080px':
    'notification_msg_instagram_resolution',
  'Instagram blocked your request': 'notification_msg_instagram_blocked',
  'Instagram detected that your post is spam, please try again with different content':
    'notification_msg_instagram_spam',
  'Instagram did not add the comment, the post itself was published. Please try again with different comment text':
    'notification_msg_instagram_comment',
  'Instagram could not process this video. If you attached audio to a video that has no sound track, set the original video volume to 0 and try again':
    'notification_msg_instagram_silent_video',
  'Instagram could not process the video, please check the video format, duration and resolution and try again':
    'notification_msg_instagram_process_video',
  'Instagram Video download failed': 'notification_msg_instagram_download',
  'Instagram carousel should have between 2 and 20 media attachments':
    'notification_msg_instagram_carousel_count',
  'Instagram media was not ready for publishing, please try again':
    'notification_msg_instagram_not_ready',
  'One of the collaborators could not be tagged, please check the username is correct, the account is public, and that it allows collaborator invites':
    'notification_msg_instagram_collaborator',
  'Collaborators are not allowed for carousel':
    'notification_msg_instagram_collaborators_carousel',
  'Instagram could not process the media':
    'notification_msg_instagram_process_media',
  'Media processing timed out': 'notification_msg_instagram_processing_timeout',
  // Facebook
  'Please re-authenticate your Facebook account':
    'notification_msg_facebook_reauth',
  'Access token has been revoked, please re-authenticate':
    'notification_msg_facebook_revoked',
  'Brandiome Social is not authorized to publish as this page, please reconnect the channel':
    'notification_msg_facebook_publish_as_page',
  'Facebook rejected the post due to missing permissions. Make sure your Facebook account has full content access to the Page, then reconnect the channel.':
    'notification_msg_facebook_permissions',
  'Photos should be smaller than 4 MB and saved as JPG, PNG':
    'notification_msg_facebook_photo_size',
  'You are posting too fast, please slow down':
    'notification_msg_facebook_too_fast',
  'Content flagged as abusive by Facebook': 'notification_msg_facebook_abusive',
  "We couldn't post your comment, A security check in facebook required to proceed.":
    'notification_msg_facebook_comment_check',
  'Invalid file': 'notification_msg_facebook_file',
  'Content violates Facebook Community Standards':
    'notification_msg_facebook_standards',
  'Page publishing authorization required, please re-authenticate':
    'notification_msg_facebook_page_auth',
  'These photos were already posted.':
    'notification_msg_facebook_duplicate_photos',
  'Cannot post Facebook.com links': 'notification_msg_facebook_links',
  'Invalid URL format in post content': 'notification_msg_facebook_url',
  'Invalid content format': 'notification_msg_facebook_format',
  'For security reasons, your account has limited access to the site for a few days':
    'notification_msg_facebook_limited',
  'Post content is too long': 'notification_msg_facebook_too_long',
  'Facebook service temporarily unavailable':
    'notification_msg_facebook_unavailable',
  'Confirm your identity before you can publish as this Page. Open the Facebook app on your phone and follow the instructions':
    'notification_msg_facebook_identity',
  'Facebook return: No permission to publish the video':
    'notification_msg_facebook_video_permission',
  'Facebook is asking you to resolve a security check. Log in at facebook.com, complete it, then try again':
    'notification_msg_facebook_checkpoint',
  'Your Facebook user no longer has a role on this Page. Ask a Page admin to grant you a role, then reconnect the channel':
    'notification_msg_facebook_no_role',
  'Facebook Page permissions are missing, please reconnect the channel and allow all permissions':
    'notification_msg_facebook_page_missing_permissions',
  'The Facebook Page or post this was targeting no longer exists, please reconnect the channel and schedule again':
    'notification_msg_facebook_gone',
  'Facebook is temporarily unavailable, please try again later':
    'notification_msg_facebook_unavailable_retry',
  'Access token expired, please re-authenticate':
    'notification_msg_facebook_token_expired',
  'An unknown error occurred, please try again later or contact support':
    'notification_msg_facebook_unknown_support',
  'Video processing failed': 'notification_msg_facebook_video_failed',
  'Facebook may have already published part of the story, please check your page before posting again to avoid duplicates':
    'notification_msg_facebook_story_partial',
  'Video processing timed out': 'notification_msg_facebook_video_timeout',
  // Threads
  'Threads access token expired': 'notification_msg_threads_token',
  'Error from Meta: We restrict certain activity to protect our community':
    'notification_msg_threads_restricted_activity',
  'User restricted': 'notification_msg_threads_user_restricted',
  'Threads rejected the link in this post as an invalid link attachment, please check the link and try again':
    'notification_msg_threads_link',
  "One of the media URLs is invalid or inaccessible, make sure it's being uploaded to Brandiome Social first":
    'notification_msg_threads_media_url',
  'Threads could not find the media container yet, please try again in a few seconds':
    'notification_msg_threads_container',
  'Post text exceeds 500 characters limit': 'notification_msg_threads_too_long',
  'Threads could not process the media, please check the media format and try again':
    'notification_msg_threads_process_media',
  'Threads took too long to process the media, please try again':
    'notification_msg_threads_timeout',
  // Pinterest
  'You can upload a maximum of 5 images per post on Pinterest.':
    'notification_msg_pinterest_images',
  'Pinterest reported a temporary error on their side. Please try posting again.':
    'notification_msg_pinterest_temporary',
  'Pinterest was unable to reach the URL provided. Please check the link and try again.':
    'notification_msg_pinterest_url',
  'The board ID must be a numeric string. Please check the board ID format.':
    'notification_msg_pinterest_board_id',
  'The specified board was not found. Please check the board ID.':
    'notification_msg_pinterest_board_missing',
  'The connected Pinterest account is not permitted to post to this board. Please check the board ID and that the account owns or can write to the board.':
    'notification_msg_pinterest_board_access',
  'Pinterest blocked the link of this pin because it may lead to spam. Please check the link, or contact Pinterest about your website.':
    'notification_msg_pinterest_spam_link',
  'When uploading a video, you must add also an image to be used as a cover image.':
    'notification_msg_pinterest_cover',
  'Pinterest may have already published this pin, please check your account before posting again to avoid duplicates':
    'notification_msg_pinterest_partial',
  'The file is corrupted and cannot be uploaded':
    'notification_msg_pinterest_corrupted',
  'The file took too long to process, please try again':
    'notification_msg_pinterest_timeout',
  // VK
  'VK denied access. Check that VK granted this app the rights it needs (wall, photos, video) and that you are an administrator or editor of the page':
    'notification_msg_vk_access',
  'VK asked for a captcha. Open vk.com, confirm you are not a robot and publish again':
    'notification_msg_vk_captcha',
  'VK asks you to confirm your account. Sign in on vk.com and publish again':
    'notification_msg_vk_confirm',
  'VK refused to publish on this wall. Check your rights and the daily posting limit':
    'notification_msg_vk_wall',
  'VK refused: an advertisement post was published too recently':
    'notification_msg_vk_ad_recent',
  'VK forbids links in this post': 'notification_msg_vk_links',
  'VK refused: too many advertisement posts': 'notification_msg_vk_ad_many',
  'VK requires two-factor authentication on your account to upload videos':
    'notification_msg_vk_two_factor',
  'VK blocked the upload because of active community strikes':
    'notification_msg_vk_strikes',
  'VK rejected the request': 'notification_msg_vk_rejected',
  'VK did not accept the media file': 'notification_msg_vk_media',
  'This channel is not linked to a VK community. Please finish connecting it and select a community.':
    'notification_msg_vk_no_community',
  // LinkedIn
  'Unable to obtain activity': 'notification_msg_linkedin_activity',
  'Resource is forbidden': 'notification_msg_linkedin_forbidden',
  'Error posting to LinkedIn': 'notification_msg_linkedin_post_error',
  'LinkedIn may have already published this post, please check your account before posting again to avoid duplicates':
    'notification_msg_linkedin_partial',
  'LinkedIn kept failing the media status check, nothing was published, please try again':
    'notification_msg_linkedin_status',
  'LinkedIn took too long to process the media, please try again':
    'notification_msg_linkedin_timeout',
  'This channel is not linked to a LinkedIn page. Please finish connecting it and select a page.':
    'notification_msg_linkedin_no_page',
  // Telegram
  'Telegram could not download your media file, please check the file and try again':
    'notification_msg_telegram_download',
};
