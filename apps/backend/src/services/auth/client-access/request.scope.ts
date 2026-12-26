import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import {
  memberScope,
  MemberScope,
  ScopedMember,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

export interface AccessRequest {
  user?: { id: string };
  org?: { id: string; users?: ScopedMember[] };
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
}

// from the membership AuthMiddleware read for this request, never from a token
export const requestScope = (req: AccessRequest): MemberScope | undefined =>
  memberScope(req.org?.users?.[0], req.user?.id ?? '');

// the scope of the signed-in member, undefined for an unlimited one
export const GetMemberScope = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    requestScope(context.switchToHttp().getRequest<AccessRequest>())
);
