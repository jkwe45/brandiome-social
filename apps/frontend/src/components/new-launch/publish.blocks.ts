'use client';

import { create } from 'zustand';
import { ReactNode, useEffect } from 'react';

// What a channel's settings tell the editor before publishing: why it must not
// publish yet, and what has to be read next to the publish button
export interface PublishState {
  block?: string;
  notice?: { key: string; node: ReactNode };
}

export const usePublishStore = create<{
  channels: Record<string, PublishState>;
  set: (id: string, state?: PublishState) => void;
}>()((set) => ({
  channels: {},
  set: (id, state) =>
    set(({ channels }) => {
      const { [id]: previous, ...rest } = channels;
      return { channels: state ? { ...rest, [id]: state } : rest };
    }),
}));

export const useReportPublishState = (id: string, state: PublishState) => {
  const set = usePublishStore((store) => store.set);
  useEffect(() => {
    set(id, state);
    return () => set(id, undefined);
  }, [id, state.block, state.notice?.key]);
};

export const findPublishBlock = (
  channels: Record<string, PublishState>,
  ids: string[]
) => ids.map((id) => channels[id]?.block).find(Boolean);
