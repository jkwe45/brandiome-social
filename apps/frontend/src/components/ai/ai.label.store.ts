'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { UseFormReturn } from 'react-hook-form';
import { AI_LABEL_PROVIDERS } from './ai.assistant.logic';

// the person agreed to mark this post as made with AI: every channel that has
// the setting turns it on, and can still turn it off
export const useAiLabelStore = create<{
  requested: boolean;
  request: () => void;
  reset: () => void;
}>((set) => ({
  requested: false,
  request: () => set({ requested: true }),
  reset: () => set({ requested: false }),
}));

export const useAiLabel = (form: UseFormReturn<any>, identifier: string) => {
  const requested = useAiLabelStore((state) => state.requested);

  useEffect(() => {
    if (requested && AI_LABEL_PROVIDERS.includes(identifier)) {
      form.setValue('made_with_ai', true, { shouldDirty: true });
    }
  }, [requested, identifier]);
};
