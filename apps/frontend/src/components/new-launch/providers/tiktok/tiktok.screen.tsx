'use client';

import { FC, useEffect, useRef } from 'react';
import SafeImage from '@gitroom/react/helpers/safe.image';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useIntegration } from '@gitroom/frontend/components/launches/helpers/use.integration';
import { useSettings } from '@gitroom/frontend/components/launches/helpers/use.values';
import { useReportPublishState } from '@gitroom/frontend/components/new-launch/publish.blocks';
import {
  commercialLabel,
  consentKind,
  isDirectPost,
  PublishBlock,
  publishBlock,
  TikTokChoices,
} from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/tiktok.rules';
import { useNeedsTikTokCreator, useTikTokCreator } from './use.tiktok.creator';
import { useVideoDuration } from './use.video.duration';

const Links: FC<{ settings: TikTokChoices }> = ({ settings }) => {
  const t = useT();
  const link = (href: string, label: string) => (
    <a
      target="_blank"
      rel="noreferrer"
      className="text-[#3a36f0] hover:underline"
      href={href}
    >
      {label}
    </a>
  );

  return (
    <div>
      {t('tiktok_consent_by_posting', "By posting, you agree to TikTok's")}{' '}
      {consentKind(settings) === 'branded' && (
        <>
          {link(
            'https://www.tiktok.com/legal/page/global/bc-policy/en',
            t('tiktok_consent_branded', 'Branded Content Policy')
          )}{' '}
          {t('and', 'and')}{' '}
        </>
      )}
      {link(
        'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en',
        t('tiktok_consent_music', 'Music Usage Confirmation')
      )}
      .
    </div>
  );
};

// the sentence a person agrees to by publishing, and what happens after
export const TikTokConsent: FC<{ settings: TikTokChoices }> = ({
  settings,
}) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-[4px] text-balance">
      <Links settings={settings} />
      <div className="text-textItemBlur">
        {t(
          'tiktok_processing_notice',
          'After publishing, it may take a few minutes for your content to process and be visible on your profile.'
        )}
      </div>
    </div>
  );
};

export const useTikTokLabelText = () => {
  const t = useT();
  return (settings: TikTokChoices, isPhoto: boolean) => {
    const label = commercialLabel(settings);
    if (!label) {
      return '';
    }
    if (label === 'paid') {
      return isPhoto
        ? t(
            'tiktok_label_photo_paid',
            "Your photo will be labeled as 'Paid partnership'"
          )
        : t(
            'tiktok_label_video_paid',
            "Your video will be labeled as 'Paid partnership'"
          );
    }
    return isPhoto
      ? t(
          'tiktok_label_photo_promotional',
          "Your photo will be labeled as 'Promotional content'"
        )
      : t(
          'tiktok_label_video_promotional',
          "Your video will be labeled as 'Promotional content'"
        );
  };
};

// keeps the choices inside what TikTok allows and tells the editor whether the
// channel can be published
export const useTikTokScreen = () => {
  const t = useT();
  const mediaDir = useMediaDirectory();
  const { value, integration } = useIntegration();
  const { watch, setValue } = useSettings();
  const needsCreator = useNeedsTikTokCreator();
  const creator = useTikTokCreator();

  const settings = {
    content_posting_method: watch('content_posting_method'),
    privacy_level: watch('privacy_level'),
    disclose: watch('disclose'),
    brand_content_toggle: watch('brand_content_toggle'),
    brand_organic_toggle: watch('brand_organic_toggle'),
  };
  const comment = watch('comment');
  const duet = watch('duet');
  const stitch = watch('stitch');

  const video = value?.[0]?.image?.find(
    (p) => (p?.path?.indexOf?.('mp4') ?? -1) > -1
  );
  const duration = useVideoDuration(
    needsCreator && video ? mediaDir.set(video.path) : undefined
  );

  const info = creator.data && creator.data.canPost ? creator.data : undefined;
  const failed = !!creator.error && !creator.isValidating;

  // off and unavailable when the creator turned it off in TikTok
  useEffect(() => {
    if (info?.commentDisabled && comment) {
      setValue('comment', false);
    }
    if (info?.duetDisabled && duet) {
      setValue('duet', false);
    }
    if (info?.stitchDisabled && stitch) {
      setValue('stitch', false);
    }
  }, [info, comment, duet, stitch]);

  // a choice the account no longer offers is asked again, never replaced. An
  // offered one is written to the list again: a saved post had it before the
  // options arrived
  useEffect(() => {
    if (info && settings.privacy_level) {
      setValue(
        'privacy_level',
        info.privacyOptions.includes(settings.privacy_level as any)
          ? settings.privacy_level
          : ''
      );
    }
  }, [info, settings.privacy_level]);

  // switching the disclosure off drops its choices, a post saved with a choice
  // and no switch keeps the choice and shows it
  const disclosed = useRef(false);
  useEffect(() => {
    const chosen =
      settings.brand_content_toggle || settings.brand_organic_toggle;
    if (disclosed.current && !settings.disclose) {
      disclosed.current = false;
      setValue('brand_content_toggle', false);
      setValue('brand_organic_toggle', false);
      return;
    }
    disclosed.current = !!settings.disclose;
    if (!settings.disclose && chosen) {
      setValue('disclose', true);
    }
  }, [
    settings.disclose,
    settings.brand_content_toggle,
    settings.brand_organic_toggle,
  ]);

  // the check reads the last answer, while a new one is on its way it waits
  const block = publishBlock({
    settings,
    needsCreator,
    creator: creator.isValidating ? undefined : creator.data,
    failed,
    duration,
  });

  const messages: Record<PublishBlock, string> = {
    loading: t(
      'tiktok_block_loading',
      'Checking your TikTok account, please wait a moment.'
    ),
    failed: t(
      'tiktok_block_failed',
      'Could not load your TikTok account. Try again, or save the post as a draft.'
    ),
    cannot_post: t(
      'tiktok_block_cannot_post',
      'TikTok does not allow this account to post right now. Please try again later.'
    ),
    too_long: t(
      'tiktok_block_too_long',
      'This video is {{length}} seconds long, TikTok allows up to {{max}} seconds for this account.',
      {
        length: Math.ceil(duration || 0),
        max: info?.maxVideoDuration,
      }
    ),
    commercial: t(
      'tiktok_block_commercial',
      'You need to indicate if your content promotes yourself, a third party, or both.'
    ),
    branded_private: t(
      'tiktok_block_branded_private',
      'Branded content visibility cannot be set to private.'
    ),
    privacy_unavailable: t(
      'tiktok_block_privacy_unavailable',
      'Choose again who can see this post.'
    ),
  };

  const reason = block ? messages[block] : undefined;
  const direct = isDirectPost(settings);
  useReportPublishState(integration!.id, {
    block: reason,
    notice: direct
      ? {
          key: `tiktok-${consentKind(settings)}`,
          node: <TikTokConsent settings={settings} />,
        }
      : undefined,
  });

  return {
    settings,
    needsCreator,
    creator,
    info,
    failed,
    reason,
    direct,
    block,
  };
};

export const TikTokCreatorCard: FC<{
  screen: ReturnType<typeof useTikTokScreen>;
}> = ({ screen }) => {
  const t = useT();
  const { needsCreator, creator, info, failed, block, reason, direct } = screen;
  if (!needsCreator) {
    return null;
  }

  return (
    <div className="flex flex-col gap-[8px] mb-[18px]">
      {!!info && (
        <div className="flex items-center gap-[10px]">
          <SafeImage
            alt={info.nickname}
            src={info.avatar || '/no-picture.jpg'}
            width={32}
            height={32}
            className="w-[32px] h-[32px] rounded-full"
          />
          <div>
            {t('tiktok_posting_as', 'Posting to TikTok as {{name}}', {
              name: info.nickname,
              interpolation: { escapeValue: false },
            })}
            {!!info.username && (
              <span className="text-textItemBlur"> @{info.username}</span>
            )}
          </div>
        </div>
      )}
      {direct &&
        (failed || block === 'cannot_post' || block === 'too_long') && (
          <div className="text-red-600 text-balance">{reason}</div>
        )}
      {!info && !failed && creator.isValidating && (
        <div className="text-textItemBlur">
          {t(
            'tiktok_block_loading',
            'Checking your TikTok account, please wait a moment.'
          )}
        </div>
      )}
      {direct && (failed || block === 'cannot_post') && (
        <button
          type="button"
          onClick={() => creator.mutate()}
          className="self-start h-[36px] px-[16px] rounded-[8px] bg-btnSimple text-[13px] font-[600]"
        >
          {t('tiktok_retry', 'Try again')}
        </button>
      )}
    </div>
  );
};
