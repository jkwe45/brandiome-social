'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  ApprovalInfo,
  chunkIds,
} from '@gitroom/frontend/components/approvals/approval.utils';

export interface ApprovalChannel {
  id?: string;
  name: string;
  picture?: string;
  providerIdentifier: string;
  customerId?: string | null;
}

export interface ApprovalCandidate {
  id: string;
  content: string;
  publishDate: string;
  state: string;
  integration: ApprovalChannel;
  approval: ApprovalInfo | null;
}

export interface ApprovalLinkPost {
  postId: string;
  content: string;
  publishDate: string;
  state: string;
  integration: ApprovalChannel;
  approval: ApprovalInfo | null;
}

export interface ApprovalLink {
  id: string;
  name: string | null;
  url: string;
  createdAt: string;
  revokedAt: string | null;
  posts: ApprovalLinkPost[];
}

const useLoad = () => {
  const fetch = useFetch();
  return useCallback(async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    return response.json();
  }, []);
};

export const useApprovalCandidates = (customer: string) => {
  const load = useLoad();
  return useSWR<ApprovalCandidate[]>(
    `/approvals/candidates${
      customer ? `?customer=${encodeURIComponent(customer)}` : ''
    }`,
    load
  );
};

export const useApprovalLinks = () => {
  const load = useLoad();
  return useSWR<ApprovalLink[]>('/approvals/links', load);
};

export const useApprovalCustomers = () => {
  const load = useLoad();
  return useSWR<{ id: string; name: string }[]>(
    '/integrations/customers',
    load
  );
};

export const useApprovalBadgeData = (ids: string[]) => {
  const load = useLoad();
  const loadAll = useCallback(async () => {
    const pages = await Promise.all(
      chunkIds(ids).map((chunk) =>
        load(`/approvals/posts?ids=${chunk.map(encodeURIComponent).join(',')}`)
      )
    );
    return Object.assign({}, ...pages) as Record<string, ApprovalInfo>;
  }, [ids.join(',')]);

  return useSWR<Record<string, ApprovalInfo>>(
    ids.length ? `/approvals/posts:${ids.join(',')}` : null,
    loadAll,
    // the client decides while the calendar is open
    { refreshInterval: 60_000, keepPreviousData: true }
  );
};
