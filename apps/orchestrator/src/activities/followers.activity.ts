import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { AnalyticsService } from '@gitroom/nestjs-libraries/database/prisma/analytics/analytics.service';

@Injectable()
@Activity()
export class FollowersActivity {
  constructor(private _analyticsService: AnalyticsService) {}

  // returns where the next page starts, nothing after the last one
  @ActivityMethod()
  snapshotFollowers(cursor?: string) {
    return this._analyticsService.snapshotPage(new Date(), cursor);
  }
}
