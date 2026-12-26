import { Injectable } from '@nestjs/common';
import { PostApproval } from '@prisma/client';
import {
  contentHash,
  effectiveStatus,
  EffectiveStatus,
  parseMedia,
} from './approval.hash';
import { ApprovalsRepository } from './approvals.repository';

export interface ApprovalInfo {
  status: Exclude<EffectiveStatus, 'NONE'>;
  decidedByName: string | null;
  decidedAt: string | null;
  comment: string | null;
}

type Threads = Awaited<ReturnType<ApprovalsRepository['getThreads']>>;

export interface Thread {
  // the post and its comments, in order
  posts: NonNullable<ReturnType<Threads['get']>>;
  hash: string;
}

export const approvalInfo = (
  record: PostApproval,
  thread?: Thread
): ApprovalInfo => {
  const status = thread
    ? effectiveStatus(record, {
        contentHash: thread.hash,
        publishDate: thread.posts[0].publishDate,
      })
    : 'OUTDATED';

  return {
    status: status as ApprovalInfo['status'],
    decidedByName: record.decidedByName,
    decidedAt: record.decidedAt?.toISOString() ?? null,
    comment: record.comment,
  };
};

// Reads the threads as they are now, for the gate, the API and the guest page
@Injectable()
export class ApprovalStatusService {
  constructor(private _approvalsRepository: ApprovalsRepository) {}

  async hasher(posts: { image?: string | null }[]) {
    const aliases = await this._approvalsRepository.getMediaAliases(
      posts
        .flatMap((post) => parseMedia(post.image))
        .map((item) => item?.path)
        .filter((path) => typeof path === 'string')
    );
    return (thread: Parameters<typeof contentHash>[0]) =>
      contentHash(thread, aliases);
  }

  async getThreads(orgId: string, rootIds: string[]) {
    const threads = await this._approvalsRepository.getThreads(orgId, rootIds);
    const hash = await this.hasher([...threads.values()].flat());

    return new Map<string, Thread>(
      [...threads].map(([id, posts]) => [id, { posts, hash: hash(posts) }])
    );
  }

  // only the posts that need approval are in the answer
  async getInfo(
    orgId: string,
    postIds: string[]
  ): Promise<Record<string, ApprovalInfo>> {
    const records = await this._approvalsRepository.findByPosts(orgId, postIds);
    const threads = await this.getThreads(
      orgId,
      records.map((record) => record.postId)
    );

    return Object.fromEntries(
      records.map((record) => [
        record.postId,
        approvalInfo(record, threads.get(record.postId)),
      ])
    );
  }
}
