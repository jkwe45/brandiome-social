import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ThrottlerRealIpGuard } from '@gitroom/nestjs-libraries/throttler/throttler.provider';
import { MetaCallbacksService } from '@gitroom/nestjs-libraries/database/prisma/meta-callbacks/meta.callbacks.service';

// Called by Meta without a login, the signed_request is the authentication
@ApiTags('Meta callbacks')
@Controller('/meta-callbacks')
@UseGuards(ThrottlerRealIpGuard)
@Throttle({ default: { limit: 300, ttl: 3600000 } })
export class MetaCallbacksController {
  constructor(private _metaCallbacksService: MetaCallbacksService) {}

  @Post('/:app/deauthorize')
  @HttpCode(200)
  async deauthorize(
    @Param('app') app: string,
    @Body('signed_request') signedRequest: unknown
  ) {
    await this._metaCallbacksService.deauthorize(app, signedRequest);
    return { success: true };
  }

  @Post('/:app/data-deletion')
  @HttpCode(200)
  dataDeletion(
    @Param('app') app: string,
    @Body('signed_request') signedRequest: unknown
  ) {
    return this._metaCallbacksService.deleteData(app, signedRequest);
  }

  @Get('/status/:code')
  status(@Param('code') code: string) {
    return this._metaCallbacksService.status(code);
  }
}
