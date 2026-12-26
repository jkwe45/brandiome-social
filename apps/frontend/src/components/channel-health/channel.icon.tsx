'use client';

import { FC } from 'react';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';

export const ChannelIcon: FC<{
  picture?: string | null;
  providerIdentifier: string;
}> = ({ picture, providerIdentifier }) => (
  <span className="relative shrink-0 w-[34px] h-[34px]">
    <ImageWithFallback
      src={picture || '/no-picture.jpg'}
      fallbackSrc="/no-picture.jpg"
      alt=""
      width={34}
      height={34}
      className="w-[34px] h-[34px] rounded-[8px]"
    />
    <PlatformIcon
      identifier={providerIdentifier}
      size={16}
      className="absolute -end-[4px] -bottom-[4px]"
      iconClassName="w-[16px] h-[16px] rounded-[4px]"
      markClassName="bg-newBgColorInner"
    />
  </span>
);
