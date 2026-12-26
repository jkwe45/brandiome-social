import {
  channelsOf,
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import { Injectable } from '@nestjs/common';
import { PostApproval } from '@prisma/client';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { fileKey, MediaAliases } from './approval.hash';

const THREAD_DEPTH = 100;

const UNPUBLISHED = ['QUEUE' as const, 'DRAFT' as const];

const threadInclude = {
  integration: {
    select: {
      id: true,
      name: true,
      picture: true,
      providerIdentifier: true,
      customerId: true,
    },
  },
};

export type DecisionData = Pick<
  PostApproval,
  | 'status'
  | 'contentHash'
  | 'approvedPublishDate'
  | 'decidedByName'
  | 'decidedAt'
  | 'comment'
>;

@Injectable()
export class ApprovalsRepository {
  constructor(
    private _post: PrismaRepository<'post'>,
    private _approval: PrismaRepository<'postApproval'>,
    private _link: PrismaRepository<'approvalLink'>,
    private _linkPost: PrismaRepository<'approvalLinkPost'>,
    private _alias: PrismaRepository<'approvalMediaAlias'>
  ) {}

  // the posts and, level by level, their comments: what the publishing sends
  async getThreads(orgId: string, rootIds: string[]) {
    const find = (where: object) =>
      this._post.model.post.findMany({
        where: { ...where, organizationId: orgId, deletedAt: null },
        include: threadInclude,
      });

    const roots = await find({ id: { in: rootIds }, parentPostId: null });
    type Row = (typeof roots)[number];
    const children = new Map<string, Row>();
    let level = roots;
    for (let depth = 0; level.length && depth < THREAD_DEPTH; depth++) {
      level = await find({ parentPostId: { in: level.map((p) => p.id) } });
      for (const child of level) {
        children.set(child.parentPostId!, child);
      }
    }

    const chain = (post: Row): Row[] => {
      const next = children.get(post.id);
      return [post, ...(next ? chain(next) : [])];
    };

    return new Map(roots.map((root) => [root.id, chain(root)]));
  }

  findByPost(orgId: string, postId: string) {
    return this._approval.model.postApproval.findFirst({
      where: { organizationId: orgId, postId },
    });
  }

  findByPosts(orgId: string, postIds: string[]) {
    return this._approval.model.postApproval.findMany({
      where: { organizationId: orgId, postId: { in: postIds } },
    });
  }

  // false when somebody else saved a decision since the record was read
  async saveDecision(record: PostApproval, data: DecisionData) {
    const { count } = await this._approval.model.postApproval.updateMany({
      where: { id: record.id, updatedAt: record.updatedAt },
      data,
    });
    return count === 1;
  }

  // true for the one call that moved the post to the drafts
  async moveToDraft(orgId: string, postId: string) {
    const { count } = await this._post.model.post.updateMany({
      where: {
        id: postId,
        organizationId: orgId,
        state: { not: 'DRAFT' },
      },
      data: { state: 'DRAFT' },
    });
    return count === 1;
  }

  findCandidates(
    orgId: string,
    customerId: string | undefined,
    now: Date,
    scope?: MemberScope
  ) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
        parentPostId: null,
        integration: {
          deletedAt: null,
          ...(customerId ? { customerId } : {}),
          ...channelsOf(scope),
        },
        OR: [{ state: 'DRAFT' }, { state: 'QUEUE', publishDate: { gte: now } }],
      },
      // the newest first, so old drafts never push the upcoming posts out
      orderBy: { publishDate: 'desc' },
      take: 200,
      include: threadInclude,
    });
  }

  findShareable(orgId: string, postIds: string[]) {
    return this._post.model.post.findMany({
      where: {
        id: { in: postIds },
        organizationId: orgId,
        deletedAt: null,
        parentPostId: null,
        state: { in: UNPUBLISHED },
      },
      select: {
        id: true,
        state: true,
        publishDate: true,
        integration: { select: { providerIdentifier: true } },
      },
    });
  }

  async createLink(
    data: {
      token: string;
      organizationId: string;
      name: string | null;
      createdById: string | null;
    },
    postIds: string[]
  ) {
    await this._approval.model.postApproval.createMany({
      data: postIds.map((postId) => ({
        postId,
        organizationId: data.organizationId,
      })),
      skipDuplicates: true,
    });
    const link = await this._link.model.approvalLink.create({ data });
    await this._linkPost.model.approvalLinkPost.createMany({
      data: postIds.map((postId) => ({ linkId: link.id, postId })),
    });
    return link;
  }

  // `only` narrows before the page is cut
  findLinks(orgId: string, only?: string[]) {
    return this._link.model.approvalLink.findMany({
      where: {
        organizationId: orgId,
        ...(only ? { id: { in: only } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  findOpenLink(token: string) {
    return this._link.model.approvalLink.findFirst({
      where: { token, revokedAt: null },
    });
  }

  findLinkPosts(linkIds: string[]) {
    return this._linkPost.model.approvalLinkPost.findMany({
      where: { linkId: { in: linkIds } },
    });
  }

  async isInLink(linkId: string, postId: string) {
    return !!(await this._linkPost.model.approvalLinkPost.findFirst({
      where: { linkId, postId },
    }));
  }

  // false when the link is not one of the organization
  async revokeLink(orgId: string, id: string) {
    const where = { id, organizationId: orgId };
    await this._link.model.approvalLink.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return !!(await this._link.model.approvalLink.findFirst({ where }));
  }

  async removeRequirement(orgId: string, postId: string) {
    const { count } = await this._approval.model.postApproval.deleteMany({
      where: { organizationId: orgId, postId },
    });
    if (count) {
      await this._linkPost.model.approvalLinkPost.deleteMany({
        where: { postId },
      });
    }
  }

  // the requirements of the posts a save is about to rewrite
  async findRequirementsBeforeSave(
    orgId: string,
    group: string | undefined,
    ids: string[]
  ) {
    if (!group && !ids.length) {
      return [];
    }
    const posts = await this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
        OR: [...(group ? [{ group }] : []), { id: { in: ids } }],
      },
      select: { id: true },
    });
    const found = await this.findByPosts(
      orgId,
      posts.map((p) => p.id)
    );
    return found.map((record) => record.postId);
  }

  // an edit that removes or reorders the first post changes the id of the
  // thread, the requirement follows it
  async moveRequirement(orgId: string, from: string[], to: string) {
    const left = from.filter((id) => id !== to);
    if (!left.length) {
      return;
    }

    if (!(await this.findByPost(orgId, to))) {
      const [first] = left;
      await this._approval.model.postApproval.updateMany({
        where: { organizationId: orgId, postId: first },
        data: { postId: to },
      });
      const links = await this._linkPost.model.approvalLinkPost.findMany({
        where: { postId: first },
      });
      await this._linkPost.model.approvalLinkPost.createMany({
        data: links.map(({ linkId }) => ({ linkId, postId: to })),
        skipDuplicates: true,
      });
    }

    for (const id of left) {
      await this.removeRequirement(orgId, id);
    }
  }

  async getMediaAliases(paths: string[]): Promise<MediaAliases> {
    const rows = paths.length
      ? await this._alias.model.approvalMediaAlias.findMany({
          where: { key: { in: paths.map(fileKey) } },
        })
      : [];
    return new Map(rows.map((row) => [row.key, row.origin]));
  }

  // the first record of a file wins, a source that was itself made from another
  // file points at that one
  async saveMediaAlias(made: string, source: string) {
    const key = fileKey(made);
    const from = fileKey(source);
    const origin = (await this.getMediaAliases([from])).get(from) ?? from;
    if (!key || !origin || key === origin) {
      return;
    }
    await this._alias.model.approvalMediaAlias.createMany({
      data: [{ key, origin }],
      skipDuplicates: true,
    });
  }

  async deleteOrganizationData(orgId: string) {
    const links = await this._link.model.approvalLink.findMany({
      where: { organizationId: orgId },
      select: { id: true },
    });
    await this._linkPost.model.approvalLinkPost.deleteMany({
      where: { linkId: { in: links.map((link) => link.id) } },
    });
    await this._link.model.approvalLink.deleteMany({
      where: { organizationId: orgId },
    });
    await this._approval.model.postApproval.deleteMany({
      where: { organizationId: orgId },
    });
  }
}
