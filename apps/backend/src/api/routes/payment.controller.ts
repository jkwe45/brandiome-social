import {
  Controller,
  HttpException,
  Param,
  Post,
  RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PaymentService } from '@gitroom/nestjs-libraries/services/payment/payment.service';
import { PRODAMUS_PROVIDER } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.config';
import { Response } from 'express';

@ApiTags('Payment')
@Controller('/payment')
export class PaymentController {
  constructor(private readonly _paymentService: PaymentService) {}

  @Post('/:provider')
  async webhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Res({ passthrough: true }) res: Response
  ) {
    // Prodamus takes only 200 as delivered, not the 201 of a Nest @Post
    if (provider === PRODAMUS_PROVIDER) {
      res.status(200);
    }

    try {
      return await this._paymentService.webhook(
        provider,
        req.rawBody,
        // @ts-ignore
        req.headers
      );
    } catch (e) {
      if (e instanceof HttpException) {
        throw e;
      }
      throw new HttpException(e, 500);
    }
  }
}
