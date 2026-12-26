import { Injectable, NotFoundException } from '@nestjs/common';
import type { Organization } from '@prisma/client';
import pLimit from 'p-limit';
import { AnalyticsRepository } from '../analytics/analytics.repository';
import { AnalyticsService } from '../analytics/analytics.service';
import type { MemberScope } from '../client-access/member.scope';
import { IntegrationService } from '../integrations/integration.service';
import { IntegrationManager } from '../../../integrations/integration.manager';
import { BrandingService } from './branding.service';
import { Budget, collectReport, DEFAULT_BUDGET } from './report.collect';
import { buildReport } from './report.data';
import { contentDisposition } from './report.filename';
import { renderReportPdf } from './report.pdf';
import { reportTexts } from './report.texts';
import type { ReportDays, ReportLang } from './report.types';

// drawing takes memory, a process draws few at once
const drawing = pLimit(2);

export interface ReportSelection {
  days: ReportDays;
  lang: ReportLang;
  customerId?: string;
  integrationId?: string;
}

const notFound = () => new NotFoundException('Nothing to report on');

@Injectable()
export class ReportsService {
  budget: Budget = DEFAULT_BUDGET;

  constructor(
    private _analyticsService: AnalyticsService,
    private _analyticsRepository: AnalyticsRepository,
    private _integrationService: IntegrationService,
    private _integrationManager: IntegrationManager,
    private _brandingService: BrandingService
  ) {}

  async options(orgId: string, scope?: MemberScope) {
    const [customers, channels] = await Promise.all([
      this._integrationService.customers(orgId, scope),
      this._analyticsRepository.getChannels(orgId, scope),
    ]);
    return {
      clients: customers
        .map(({ id, name }) => ({
          id,
          name,
          channels: channels.filter((channel) => channel.customerId === id)
            .length,
        }))
        .filter((client) => client.channels)
        .sort((a, b) => a.name.localeCompare(b.name)),
      channels: channels.map((channel) => ({
        id: channel.id,
        name: channel.name,
        identifier: channel.providerIdentifier,
        picture: channel.picture,
      })),
    };
  }

  // the name of what was chosen; a foreign, deleted, hidden or empty choice is
  // not found
  private async subject(
    orgId: string,
    selection: ReportSelection,
    scope?: MemberScope
  ) {
    const { customerId, integrationId } = selection;
    if (integrationId) {
      const [channel] = await this._analyticsRepository.getChannels(
        orgId,
        scope,
        { integrationId }
      );
      if (!channel) {
        throw notFound();
      }
      return channel.name;
    }
    if (!customerId) {
      return undefined;
    }
    const [customers, channels] = await Promise.all([
      this._integrationService.customers(orgId, scope),
      this._analyticsRepository.getChannels(orgId, scope, { customerId }),
    ]);
    const customer = customers.find((one) => one.id === customerId);
    if (!customer || !channels.length) {
      throw notFound();
    }
    return customer.name;
  }

  private network(identifier: string) {
    const name =
      this._integrationManager.getSocialIntegration(identifier)?.name;
    return name ? name.split('\n')[0] : identifier;
  }

  async pdf(
    org: Organization,
    selection: ReportSelection,
    scope?: MemberScope,
    now = new Date()
  ) {
    const { days, lang, customerId, integrationId } = selection;
    const subject = await this.subject(org.id, selection, scope);
    const [brand, data] = await Promise.all([
      this._brandingService.brand(org.id),
      collectReport(
        this._analyticsService,
        {
          org,
          days,
          now,
          scope,
          filter: { customerId, integrationId },
          network: (identifier) => this.network(identifier),
        },
        this.budget
      ),
    ]);
    const model = buildReport({
      ...data,
      lang,
      days,
      subject,
      agency: brand.name ?? brand.defaultName,
      logo: brand.logo,
      generatedAt: now,
    });
    return {
      file: await drawing(() => renderReportPdf(model)),
      disposition: contentDisposition(
        subject ?? reportTexts(lang).allChannels,
        data.to
      ),
    };
  }
}
