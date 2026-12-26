import { Controller, Get, Param, Query } from '@nestjs/common';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { ApiTags } from '@nestjs/swagger';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { AnalyticsService } from '@gitroom/nestjs-libraries/database/prisma/analytics/analytics.service';
import {
  AnalyticsPostMetricsDto,
  AnalyticsPostsDto,
  AnalyticsRangeDto,
} from '@gitroom/nestjs-libraries/dtos/analytics/analytics.dto';

import { GetMemberScope } from '@gitroom/backend/services/auth/client-access/request.scope';
import { MemberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

@ApiTags('Analytics')
@Controller('/analytics')
export class AnalyticsController {
  constructor(
    private _integrationService: IntegrationService,
    private _postsService: PostsService,
    private _analyticsService: AnalyticsService
  ) {}

  // The fixed paths stay above '/:integration', which would take them
  @Get('/overview')
  async getOverview(
    @GetOrgFromRequest() org: Organization,
    @Query() query: AnalyticsRangeDto,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._analyticsService.overview(
      org.id,
      query.date,
      undefined,
      scope
    );
  }

  @Get('/overview/:integration')
  async getOverviewChannel(
    @GetOrgFromRequest() org: Organization,
    @Param('integration') integration: string,
    @Query() query: AnalyticsRangeDto
  ) {
    return this._analyticsService.channelMetrics(org, integration, query.date);
  }

  @Get('/posts')
  async getPosts(
    @GetOrgFromRequest() org: Organization,
    @Query() query: AnalyticsPostsDto,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._analyticsService.posts(
      org.id,
      {
        days: query.date,
        page: query.page || 0,
        sort: query.sort || 'date',
        dir: query.dir || 'desc',
        integrationId: query.integration,
      },
      undefined,
      scope
    );
  }

  @Get('/posts/metrics')
  async getPostsMetrics(
    @GetOrgFromRequest() org: Organization,
    @Query() query: AnalyticsPostMetricsDto
  ) {
    return this._analyticsService.postMetrics(org.id, query.ids, query.date);
  }

  @Get('/posts/export')
  async getPostsExport(
    @GetOrgFromRequest() org: Organization,
    @Query() query: AnalyticsPostsDto,
    @GetMemberScope() scope?: MemberScope
  ) {
    return this._analyticsService.exportPosts(
      org.id,
      query.date,
      query.integration,
      undefined,
      scope
    );
  }

  @Get('/:integration')
  async getIntegration(
    @GetOrgFromRequest() org: Organization,
    @Param('integration') integration: string,
    @Query('date') date: string
  ) {
    return this._integrationService.checkAnalytics(org, integration, date);
  }

  @Get('/:integration/posts')
  async getIntegrationPosts(
    @GetOrgFromRequest() org: Organization,
    @Param('integration') integration: string,
    @Query('date') date: string
  ) {
    return this._postsService.getChannelPostsAnalytics(
      org.id,
      integration,
      +date
    );
  }

  @Get('/post/:postId')
  async getPostAnalytics(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Query('date') date: string
  ) {
    return this._postsService.checkPostAnalytics(org.id, postId, +date);
  }
}
