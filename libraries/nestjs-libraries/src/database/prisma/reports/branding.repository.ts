import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

@Injectable()
export class BrandingRepository {
  constructor(
    private _branding: PrismaRepository<'reportBranding'>,
    private _organization: PrismaRepository<'organization'>
  ) {}

  get(organizationId: string) {
    return this._branding.model.reportBranding.findUnique({
      where: { organizationId },
      select: { name: true, logo: true },
    });
  }

  organizationName(organizationId: string) {
    return this._organization.model.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    });
  }

  save(
    organizationId: string,
    data: { name?: string | null; logo?: Buffer | null }
  ) {
    return this._branding.model.reportBranding.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
      select: { id: true },
    });
  }
}
