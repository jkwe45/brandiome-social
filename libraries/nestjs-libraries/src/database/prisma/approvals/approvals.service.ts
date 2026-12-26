import {
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { CreateApprovalLinkDto } from '@gitroom/nestjs-libraries/dtos/approvals/approvals.dto';
import { ApprovalStatusService } from './approval.status.service';
import { approvalUrl, mediaView } from './approval.views';
import { ApprovalsRepository } from './approvals.repository';

// a post this close to its time may be publishing right now
const RESTART_MARGIN_MS = 60 * 1000;

// What the team does with approvals
@Injectable()
export class ApprovalsService {
  private readonly _logger = new Logger(ApprovalsService.name);

  constructor(
    private _approvalsRepository: ApprovalsRepository,
    private _statusService: ApprovalStatusService,
    private _postsService: PostsService
  ) {}

  badges(orgId: string, postIds: string[]) {
    return this._statusService.getInfo(orgId, postIds);
  }

  async candidates(
    orgId: string,
    customerId?: string,
    scope?: MemberScope
  ) {
    const posts = await this._approvalsRepository.findCandidates(
      orgId,
      customerId,
      new Date(),
      scope
    );
    const info = await this._statusService.getInfo(
      orgId,
      posts.map((post) => post.id)
    );

    return [...posts].reverse().map((post) => ({
      id: post.id,
      content: post.content,
      publishDate: post.publishDate,
      state: post.state,
      image: mediaView(post.image),
      integration: post.integration,
      approval: info[post.id] ?? null,
    }));
  }

  async links(orgId: string, only?: string[]) {
    const links = await this._approvalsRepository.findLinks(orgId, only);
    const linkPosts = await this._approvalsRepository.findLinkPosts(
      links.map((link) => link.id)
    );
    const ids = [...new Set(linkPosts.map((item) => item.postId))];
    const [threads, info] = await Promise.all([
      this._statusService.getThreads(orgId, ids),
      this._statusService.getInfo(orgId, ids),
    ]);

    return links.map((link) => ({
      id: link.id,
      name: link.name,
      url: approvalUrl(link.token),
      createdAt: link.createdAt,
      revokedAt: link.revokedAt,
      posts: linkPosts
        .filter((item) => item.linkId === link.id)
        .map((item) => threads.get(item.postId)?.posts[0])
        .filter((post) => post && info[post.id])
        .sort((a, b) => a!.publishDate.getTime() - b!.publishDate.getTime())
        .map((post) => ({
          postId: post!.id,
          content: post!.content,
          publishDate: post!.publishDate,
          state: post!.state,
          integration: post!.integration,
          approval: info[post!.id],
        })),
    }));
  }

  async createLink(
    orgId: string,
    userId: string | null,
    body: CreateApprovalLinkDto
  ) {
    const postIds = [...new Set(body.postIds)];
    const posts = await this._approvalsRepository.findShareable(orgId, postIds);
    if (posts.length !== postIds.length) {
      throw new BadRequestException(
        'Only your own scheduled posts and drafts can be sent for approval'
      );
    }

    const link = await this._approvalsRepository.createLink(
      {
        token: randomBytes(32).toString('base64url'),
        organizationId: orgId,
        name: body.name?.trim() || null,
        createdById: userId,
      },
      postIds
    );

    // not awaited, as when a post is saved: the link must not wait for Temporal
    this.restartWorkflows(orgId, posts).catch((err) =>
      this._logger.error(
        `Could not restart the posts of approval link ${link.id}`,
        (err as Error)?.stack
      )
    );

    return { id: link.id, url: approvalUrl(link.token) };
  }

  // a post scheduled before the gate was released may be waiting in an older
  // workflow that does not ask for approval
  private async restartWorkflows(
    orgId: string,
    posts: Awaited<ReturnType<ApprovalsRepository['findShareable']>>
  ) {
    const soon = Date.now() + RESTART_MARGIN_MS;
    for (const post of posts) {
      if (post.state === 'QUEUE' && post.publishDate.getTime() > soon) {
        await this._postsService.startWorkflow(
          post.integration.providerIdentifier.split('-')[0].toLowerCase(),
          post.id,
          orgId,
          post.state
        );
      }
    }
  }

  async revokeLink(orgId: string, id: string) {
    if (!(await this._approvalsRepository.revokeLink(orgId, id))) {
      throw new NotFoundException('Link not found');
    }
    return { ok: true };
  }

  async cancel(orgId: string, postId: string) {
    await this._approvalsRepository.removeRequirement(orgId, postId);
    return { ok: true };
  }
}
