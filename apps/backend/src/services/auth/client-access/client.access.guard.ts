import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';
import { MemberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import {
  isRecord,
  mediaRef,
  nestedMediaRefs,
  notFound,
  optionalString,
  requiredString,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/media.refs';
import {
  findRule,
  Ref,
  RouteCheck,
} from '@gitroom/backend/services/auth/client-access/access.routes';
import {
  AccessRequest,
  requestScope,
} from '@gitroom/backend/services/auth/client-access/request.scope';

// never HttpForbiddenException: its filter signs the member out
export const refused = () =>
  new ForbiddenException('Your access does not include this action');

const field = (req: AccessRequest, from: Ref['from'], key: string) => {
  const source = req[from];
  return isRecord(source) ? source[key] : undefined;
};

const refIds = (req: AccessRequest, ref: Ref): string[] => {
  const value = field(req, ref.from, ref.key);
  if (ref.many === 'array') {
    if (!Array.isArray(value) || !value.length) {
      throw notFound();
    }
    return value.map(requiredString);
  }
  const single = optionalString(value);
  const ids =
    single && ref.many === 'comma'
      ? single.split(',').filter(Boolean)
      : single
      ? [single]
      : [];
  if (!ids.length && !ref.optional) {
    throw notFound();
  }
  return ids;
};

// Runs for every request; only a limited member is affected. Default deny
@Injectable()
export class ClientAccessGuard implements CanActivate {
  constructor(private _access: ClientAccessService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AccessRequest>();
    const scope = requestScope(req);
    if (!scope) {
      return true;
    }

    const rule = findRule(context.getClass().name, context.getHandler().name);
    if (!rule || rule.access === 'denied') {
      throw refused();
    }

    const orgId = req.org!.id;
    for (const ref of rule.refs ?? []) {
      await this.assertRef(orgId, scope, req, ref);
    }
    if (rule.check) {
      await this.assertCheck(orgId, scope, req, rule.check);
    }
    return true;
  }

  private async assertRef(
    orgId: string,
    scope: MemberScope,
    req: AccessRequest,
    ref: Ref
  ) {
    const ids = refIds(req, ref);
    if (!ids.length) {
      return;
    }
    const access = this._access;
    switch (ref.kind) {
      case 'channel':
        return access.assertChannels(orgId, scope, ids);
      case 'post':
        return access.assertPosts(orgId, scope, ids);
      case 'media':
        return access.assertMedia(
          orgId,
          scope,
          ids.map((id) => ({ id, paths: [] }))
        );
    }
    const one = {
      group: access.assertGroup,
      comment: access.assertComment,
      inbox: access.assertInboxItem,
      failure: access.assertFailure,
      link: access.assertLink,
      plug: access.assertPlug,
    }[ref.kind];
    for (const id of ids) {
      await one.call(access, orgId, scope, id);
    }
  }

  private async assertCheck(
    orgId: string,
    scope: MemberScope,
    req: AccessRequest,
    check: RouteCheck
  ) {
    switch (check) {
      case 'postsBody':
        return this._access.assertPostsBody(orgId, scope, req.body);
      case 'reconnect':
        // without refresh it would connect a new channel
        if (!optionalString(field(req, 'query', 'refresh'))) {
          throw refused();
        }
        return this._access.assertReconnect(
          orgId,
          scope,
          requiredString(field(req, 'params', 'integration')),
          requiredString(field(req, 'query', 'refresh'))
        );
      case 'videoFiles':
        return this._access.assertMedia(
          orgId,
          scope,
          nestedMediaRefs(field(req, 'body', 'customParams'))
        );
      case 'profilePicture': {
        const picture = field(req, 'body', 'picture');
        return picture
          ? this._access.assertProfilePicture(scope, mediaRef(picture), orgId)
          : undefined;
      }
      case 'channelPicture': {
        const picture = optionalString(field(req, 'body', 'picture'));
        return picture
          ? this._access.assertChannelPicture(
              orgId,
              scope,
              requiredString(field(req, 'params', 'id')),
              picture
            )
          : undefined;
      }
    }
  }
}
