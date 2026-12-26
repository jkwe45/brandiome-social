import { HttpException, Injectable } from '@nestjs/common';
import { ClientAccessRepository } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.repository';
import {
  memberScope,
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import {
  MediaRef,
  notFound,
  savedMediaRefs,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/media.refs';
import { readPostsBody } from '@gitroom/nestjs-libraries/database/prisma/client-access/posts.body';

type ScopedPost = Awaited<
  ReturnType<ClientAccessRepository['findPosts']>
>[number];

const inScope = (orgId: string, scope: MemberScope, post: ScopedPost) =>
  post.organizationId === orgId &&
  !post.integration.deletedAt &&
  !!post.integration.customerId &&
  scope.customerIds.includes(post.integration.customerId);

const ensure = (allowed: boolean) => {
  if (!allowed) {
    throw notFound();
  }
};

// Whether a limited member may touch something. Every refusal is a 404
@Injectable()
export class ClientAccessService {
  constructor(private _repository: ClientAccessRepository) {}

  // the membership as it is now, for work outside a dashboard request
  async membership(userId: string, organizationId: string) {
    const member = await this._repository.findMember(userId, organizationId);
    return {
      member: !!member,
      scope: memberScope(member ?? undefined, userId),
    };
  }

  // What the membership is after an admin saved it. limited: false clears the list
  async setClients(
    organizationId: string,
    userId: string,
    limited: boolean,
    clientIds: string[]
  ) {
    const member = await this._repository.findAnyMember(userId, organizationId);
    if (!member) {
      throw new HttpException('Team member not found', 404);
    }
    if (member.role !== 'USER') {
      throw new HttpException(
        'Only a member with role USER can be limited',
        400
      );
    }
    const ids = limited ? [...new Set(clientIds)] : [];
    await this.assertOwnClients(organizationId, ids);
    await this._repository.saveMember(userId, organizationId, limited, ids);
    return { ok: true };
  }

  async assertOwnClients(organizationId: string, ids: string[]) {
    const unique = [...new Set(ids)];
    if (
      unique.length &&
      (await this._repository.countCustomers(organizationId, unique)) !==
        unique.length
    ) {
      throw new HttpException('Unknown client', 400);
    }
  }

  async assertChannels(orgId: string, scope: MemberScope, ids: string[]) {
    ensure(await this._repository.hasChannels(orgId, scope, ids));
  }

  async assertPosts(orgId: string, scope: MemberScope, ids: string[]) {
    ensure(await this._repository.hasPosts(orgId, scope, ids));
  }

  // a group as a whole
  async assertGroup(orgId: string, scope: MemberScope, group: string) {
    const posts = await this._repository.findGroup(orgId, group);
    ensure(
      posts.length > 0 && posts.every((post) => inScope(orgId, scope, post))
    );
  }

  async assertComment(orgId: string, scope: MemberScope, id: string) {
    const postId = await this._repository.findCommentPost(id);
    ensure(!!postId);
    await this.assertPosts(orgId, scope, [postId!]);
  }

  async assertInboxItem(orgId: string, scope: MemberScope, id: string) {
    const channel = await this._repository.findInboxChannel(orgId, id);
    ensure(!!channel);
    await this.assertChannels(orgId, scope, [channel!]);
  }

  async assertFailure(orgId: string, scope: MemberScope, id: string) {
    const failure = await this._repository.findFailure(orgId, id);
    ensure(!!failure);
    await this.assertChannels(orgId, scope, [failure!.integrationId]);
    await this.assertPosts(orgId, scope, [failure!.postId]);
  }

  async assertPlug(orgId: string, scope: MemberScope, id: string) {
    const channel = await this._repository.findPlugChannel(orgId, id);
    ensure(!!channel);
    await this.assertChannels(orgId, scope, [channel!]);
  }

  // approval links are visible only when every post in them is
  async visibleLinkIds(orgId: string, scope: MemberScope, only?: string[]) {
    const links = await this._repository.findLinks(orgId, only);
    const rows = await this._repository.findLinkPosts(links.map((l) => l.id));
    const allowed = new Set(
      await this._repository.findPostIdsInScope(
        orgId,
        scope,
        rows.map((row) => row.postId)
      )
    );
    return links
      .map((link) => link.id)
      .filter((id) => {
        const posts = rows.filter((row) => row.linkId === id);
        return posts.length > 0 && posts.every((p) => allowed.has(p.postId));
      });
  }

  async assertLink(orgId: string, scope: MemberScope, id: string) {
    ensure((await this.visibleLinkIds(orgId, scope, [id])).length === 1);
  }

  // own files, and the ones the edited posts already hold
  async assertMedia(
    orgId: string,
    scope: MemberScope,
    refs: MediaRef[],
    saved: MediaRef[] = []
  ) {
    const ids = refs.flatMap((ref) => (ref.id ? [ref.id] : []));
    const paths = refs.flatMap((ref) => ref.paths);
    if (!ids.length && !paths.length) {
      return;
    }
    const own = await this._repository.findOwnMedia(
      orgId,
      scope.userId,
      ids,
      paths
    );
    const allowedIds = new Set([
      ...own.map((media) => media.id),
      ...saved.flatMap((ref) => (ref.id ? [ref.id] : [])),
    ]);
    const allowedPaths = new Set([
      ...own.flatMap((media) => [media.path, media.thumbnail]),
      ...saved.flatMap((ref) => ref.paths),
    ]);
    ensure(
      ids.every((id) => allowedIds.has(id)) &&
        paths.every((path) => allowedPaths.has(path))
    );
  }

  async assertPostsBody(orgId: string, scope: MemberScope, body: unknown) {
    const read = readPostsBody(body);
    await this.assertChannels(orgId, scope, read.channels);

    const existing = await this._repository.findPosts(read.postIds);
    const groups = await Promise.all(
      read.groups.map((group) => this._repository.findGroup(orgId, group))
    );
    const edited = [...existing, ...groups.flat()];
    const tagged = await this._repository.findPosts(read.taggedPostIds);
    ensure([...edited, ...tagged].every((post) => inScope(orgId, scope, post)));
    // automations are not theirs to choose, only to keep
    ensure(
      read.automations.every((id) =>
        edited.some((post) => post.automationId === id)
      )
    );
    await this.assertMedia(
      orgId,
      scope,
      read.media,
      edited.flatMap(savedMediaRefs)
    );
  }

  // a new picture of the member's own profile
  async assertProfilePicture(
    scope: MemberScope,
    picture: MediaRef,
    orgId: string
  ) {
    const current = (await this._repository.findUserPicture(scope.userId))
      ?.picture;
    await this.assertMedia(
      orgId,
      scope,
      [picture],
      current ? [{ id: current.id, paths: [current.path] }] : []
    );
  }

  async assertChannelPicture(
    orgId: string,
    scope: MemberScope,
    channelId: string,
    path: string
  ) {
    const current = (await this._repository.findChannelById(orgId, channelId))
      ?.picture;
    await this.assertMedia(
      orgId,
      scope,
      [{ paths: [path] }],
      current ? [{ paths: [current] }] : []
    );
  }

  // Reconnecting a channel in scope, of the same platform, and nothing else
  async assertReconnect(
    orgId: string,
    scope: MemberScope,
    provider: string,
    internalId: string
  ) {
    const channel = await this._repository.findChannel(orgId, scope, {
      internalId,
    });
    ensure(!!channel && channel.providerIdentifier === provider);
  }
}
