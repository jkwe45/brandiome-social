import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';
import {
  AccessLimitsDto,
  CreateInviteDto,
  SetAccessDto,
} from '@gitroom/nestjs-libraries/dtos/access/access.dto';

@ApiTags('Admin')
@Controller('/admin/access')
export class AdminAccessController {
  constructor(private _accessService: AccessService) {}

  private assertSuperAdmin(user: User) {
    if (!user?.isSuperAdmin) {
      throw new HttpException('Unauthorized', 400);
    }
  }

  @Get('/organizations')
  listOrganizations(
    @GetUserFromRequest() user: User,
    @Query('search') search?: string,
    @Query('page') page?: string
  ) {
    this.assertSuperAdmin(user);
    return this._accessService.listOrganizations(
      String(search || '')
        .trim()
        .slice(0, 100),
      Math.min(Math.max(Math.floor(Number(page)) || 0, 0), 10000)
    );
  }

  @Get('/organizations/:organizationId')
  getOrganization(
    @GetUserFromRequest() user: User,
    @Param('organizationId') organizationId: string
  ) {
    this.assertSuperAdmin(user);
    return this._accessService.getOrganizationAccess(organizationId);
  }

  @Post('/organizations/:organizationId')
  setAccess(
    @GetUserFromRequest() user: User,
    @Param('organizationId') organizationId: string,
    @Body() body: SetAccessDto
  ) {
    this.assertSuperAdmin(user);
    return this._accessService.setAccess(user.id, organizationId, body);
  }

  @Delete('/organizations/:organizationId/:id')
  revokeAccess(
    @GetUserFromRequest() user: User,
    @Param('organizationId') organizationId: string,
    @Param('id') id: string
  ) {
    this.assertSuperAdmin(user);
    return this._accessService.revokeAccess(user.id, organizationId, id);
  }

  @Get('/free-plan')
  getFreePlan(@GetUserFromRequest() user: User) {
    this.assertSuperAdmin(user);
    return this._accessService.getFreePlan();
  }

  @Put('/free-plan')
  saveFreePlan(
    @GetUserFromRequest() user: User,
    @Body() body: AccessLimitsDto
  ) {
    this.assertSuperAdmin(user);
    return this._accessService.saveFreePlan(user.id, body);
  }

  @Get('/invites')
  listInvites(@GetUserFromRequest() user: User) {
    this.assertSuperAdmin(user);
    return this._accessService.listInvites();
  }

  @Post('/invites')
  createInvite(
    @GetUserFromRequest() user: User,
    @Body() body: CreateInviteDto
  ) {
    this.assertSuperAdmin(user);
    return this._accessService.createInvite(user.id, body);
  }

  @Delete('/invites/:id')
  revokeInvite(@GetUserFromRequest() user: User, @Param('id') id: string) {
    this.assertSuperAdmin(user);
    return this._accessService.revokeInvite(id);
  }
}
