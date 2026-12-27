import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { AiService } from '@gitroom/nestjs-libraries/ai/ai.service';
import { AiStatusService } from '@gitroom/nestjs-libraries/ai/ai.status.service';
import { AiTextDto } from '@gitroom/nestjs-libraries/dtos/ai/ai.text.dto';

@ApiTags('AI')
@Controller('/ai')
export class AiController {
  constructor(
    private _aiService: AiService,
    private _aiStatusService: AiStatusService
  ) {}

  @Get('/status')
  status(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User
  ) {
    return this._aiStatusService.status(org, user);
  }

  // the plan's limit and the rest are checked by the gate behind the service
  @Post('/text')
  text(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: AiTextDto
  ) {
    return this._aiService.composer(
      {
        organizationId: org.id,
        userId: user.id,
        isSuperAdmin: user.isSuperAdmin,
      },
      body
    );
  }
}
