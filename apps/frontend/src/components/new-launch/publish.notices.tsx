'use client';

import { FC, Fragment } from 'react';
import { findPublishBlock, usePublishStore } from './publish.blocks';

// shown above the publish buttons, whether the channel settings are open or not
export const PublishNotices: FC<{ ids: string[] }> = ({ ids }) => {
  const channels = usePublishStore((store) => store.channels);
  const block = findPublishBlock(channels, ids);
  const notices = Object.values(
    Object.fromEntries(
      ids
        .map((id) => channels[id]?.notice)
        .filter((notice) => !!notice)
        .map((notice) => [notice!.key, notice!.node])
    )
  );

  if (!block && !notices.length) {
    return null;
  }

  return (
    <div className="border-t border-newBorder px-[20px] py-[8px] text-[12px] flex flex-col gap-[4px]">
      {!!block && <div className="text-red-600">{block}</div>}
      {notices.map((node, index) => (
        <Fragment key={index}>{node}</Fragment>
      ))}
    </div>
  );
};
