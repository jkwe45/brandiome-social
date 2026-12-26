import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Organization } from '@prisma/client';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { BrandingService } from '@gitroom/nestjs-libraries/database/prisma/reports/branding.service';
import { MAX_LOGO_BYTES } from '@gitroom/nestjs-libraries/database/prisma/reports/logo.image';
import { ReportsService } from '@gitroom/nestjs-libraries/database/prisma/reports/reports.service';
import {
  ReportBrandingDto,
  ReportPdfDto,
} from '@gitroom/nestjs-libraries/dtos/reports/reports.dto';
import { ThrottlerRealIpGuard } from '@gitroom/nestjs-libraries/throttler/throttler.provider';
import { PermissionsService } from '@gitroom/backend/services/auth/permissions/permissions.service';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { GetMemberScope } from '@gitroom/backend/services/auth/client-access/request.scope';
import { MemberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

type Member = Organization & {
  users?: { role?: 'USER' | 'ADMIN' | 'SUPERADMIN' }[];
};

const isAdmin = (org?: Member) =>
  ['ADMIN', 'SUPERADMIN'].includes(org?.users?.[0]?.role ?? '');

// a guard, so it answers before an upload is read
@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (!isAdmin(context.switchToHttp().getRequest().org)) {
      throw new ForbiddenException('Only an admin can change the branding');
    }
    return true;
  }
}

const REPORTS: [AuthorizationActions, Sections] = [
  AuthorizationActions.Create,
  Sections.REPORTS,
];
const HOUR = 60 * 60 * 1000;

@ApiTags('Reports')
@Controller('/reports')
export class ReportsController {
  constructor(
    private _reportsService: ReportsService,
    private _brandingService: BrandingService,
    private _permissionsService: PermissionsService
  ) {}

  @Get('/branding')
  branding(@GetOrgFromRequest() org: Member) {
    return this._brandingService.view(org.id, isAdmin(org));
  }

  @Put('/branding')
  @CheckPolicies(REPORTS)
  @UseGuards(AdminRoleGuard)
  saveBranding(
    @GetOrgFromRequest() org: Member,
    @Body() body: ReportBrandingDto
  ) {
    return this._brandingService.setName(org.id, body.name);
  }

  @Post('/branding/logo')
  @CheckPolicies(REPORTS)
  @UseGuards(AdminRoleGuard, ThrottlerRealIpGuard)
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_LOGO_BYTES, files: 1, fields: 0, parts: 1 },
    })
  )
  uploadLogo(
    @GetOrgFromRequest() org: Member,
    @UploadedFile() file?: Express.Multer.File
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'logo_missing',
        message: 'No file was sent',
      });
    }
    return this._brandingService.setLogo(org.id, file.buffer);
  }

  @Delete('/branding/logo')
  @CheckPolicies(REPORTS)
  @UseGuards(AdminRoleGuard)
  removeLogo(@GetOrgFromRequest() org: Member) {
    return this._brandingService.removeLogo(org.id);
  }

  @Get('/options')
  async options(
    @GetOrgFromRequest() org: Member,
    @GetMemberScope() scope?: MemberScope
  ) {
    const [ability, options] = await Promise.all([
      this._permissionsService.check(
        org.id,
        org.createdAt,
        org.users?.[0]?.role ?? 'USER',
        [REPORTS]
      ),
      this._reportsService.options(org.id, scope),
    ]);
    return { available: ability.can(...REPORTS), ...options };
  }

  @Get('/pdf')
  @CheckPolicies(REPORTS)
  @UseGuards(ThrottlerRealIpGuard)
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  async pdf(
    @GetOrgFromRequest() org: Member,
    @Query() query: ReportPdfDto,
    @Res() res: Response,
    @GetMemberScope() scope?: MemberScope
  ) {
    if (query.customer && query.integration) {
      throw new BadRequestException('Choose a client or a channel, not both');
    }
    const { file, disposition } = await this._reportsService.pdf(
      org,
      {
        days: query.date,
        lang: query.lang,
        customerId: query.customer,
        integrationId: query.integration,
      },
      scope
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store',
    });
    res.end(file);
  }
}
