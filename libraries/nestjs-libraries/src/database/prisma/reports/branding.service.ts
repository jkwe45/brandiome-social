import { Injectable } from '@nestjs/common';
import { BrandingRepository } from './branding.repository';
import { normalizeLogo } from './logo.image';

@Injectable()
export class BrandingService {
  constructor(private _repository: BrandingRepository) {}

  // what a report is headed with
  async brand(organizationId: string) {
    const [branding, organization] = await Promise.all([
      this._repository.get(organizationId),
      this._repository.organizationName(organizationId),
    ]);
    const defaultName = organization?.name ?? '';
    return {
      name: branding?.name ?? null,
      defaultName,
      logo: branding?.logo ? Buffer.from(branding.logo) : undefined,
    };
  }

  async view(organizationId: string, canEdit: boolean) {
    const { name, defaultName, logo } = await this.brand(organizationId);
    return {
      name,
      defaultName,
      logo: logo ? `data:image/png;base64,${logo.toString('base64')}` : null,
      canEdit,
    };
  }

  async setName(organizationId: string, name: string | null) {
    await this._repository.save(organizationId, { name });
    return this.view(organizationId, true);
  }

  async setLogo(organizationId: string, file: Buffer) {
    const logo = await normalizeLogo(file);
    await this._repository.save(organizationId, { logo });
    return this.view(organizationId, true);
  }

  async removeLogo(organizationId: string) {
    await this._repository.save(organizationId, { logo: null });
    return this.view(organizationId, true);
  }
}
