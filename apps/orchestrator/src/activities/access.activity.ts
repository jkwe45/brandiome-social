import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { AccessService } from '@gitroom/nestjs-libraries/database/prisma/access/access.service';

@Injectable()
@Activity()
export class AccessActivity {
  constructor(private _accessService: AccessService) {}

  @ActivityMethod()
  endExpiredAccess() {
    return this._accessService.endExpired();
  }
}
