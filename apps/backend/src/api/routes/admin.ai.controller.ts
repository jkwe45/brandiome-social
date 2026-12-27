import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { AiUsageService } from '@gitroom/nestjs-libraries/database/prisma/ai-usage/ai.usage.service';
import { assertSuperAdmin } from '@gitroom/backend/services/auth/assert.super.admin';

@ApiTags('Admin')
@Controller('/admin/ai')
export class AdminAiController {
  constructor(private _aiUsageService: AiUsageService) {}

  @Get('/usage')
  usage(@GetUserFromRequest() user: User) {
    assertSuperAdmin(user);
    return this._aiUsageService.summary();
  }
}
