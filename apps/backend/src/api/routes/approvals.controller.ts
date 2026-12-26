import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { ApprovalsService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approvals.service';
import {
  ApprovalBadgesDto,
  ApprovalCandidatesDto,
  CreateApprovalLinkDto,
} from '@gitroom/nestjs-libraries/dtos/approvals/approvals.dto';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';

import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';
import { GetMemberScope } from '@gitroom/backend/services/auth/client-access/request.scope';
import { MemberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

@ApiTags('Approvals')
@Controller('/approvals')
export class ApprovalsController {
  constructor(
    private _approvalsService: ApprovalsService,
    private _clientAccessService: ClientAccessService
  ) {}

  @Get('/candidates')
  candidates(
    @GetOrgFromRequest() org: Organization,
    @Query() query: ApprovalCandidatesDto,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._approvalsService.candidates(org.id, query.customer, scope);
  }

  @Get('/links')
  async links(
    @GetOrgFromRequest() org: Organization,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._approvalsService.links(
      org.id,
      scope && (await this._clientAccessService.visibleLinkIds(org.id, scope))
    );
  }

  @Post('/links')
  @CheckPolicies([AuthorizationActions.Create, Sections.APPROVALS])
  createLink(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: CreateApprovalLinkDto
  ) {
    return this._approvalsService.createLink(org.id, user.id, body);
  }

  @Post('/links/:id/revoke')
  revoke(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._approvalsService.revokeLink(org.id, id);
  }

  @Get('/posts')
  badges(
    @GetOrgFromRequest() org: Organization,
    @Query() query: ApprovalBadgesDto
  ) {
    return this._approvalsService.badges(org.id, query.ids.split(','));
  }

  @Delete('/posts/:postId')
  cancel(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._approvalsService.cancel(org.id, postId);
  }
}
