import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { ProdamusOrderDto } from '@gitroom/nestjs-libraries/dtos/billing/prodamus.order.dto';
import { PaymentOrderService } from '@gitroom/nestjs-libraries/database/prisma/payment-orders/payment.order.service';

// one-time payments, the same right to make them as /billing/subscribe
@ApiTags('Billing')
@Controller('/billing/prodamus')
export class ProdamusBillingController {
  constructor(private _paymentOrderService: PaymentOrderService) {}

  @Post('/orders')
  @CheckPolicies([AuthorizationActions.Create, Sections.ADMIN])
  createOrder(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: ProdamusOrderDto
  ) {
    return this._paymentOrderService.create(org.id, user, body);
  }

  @Get('/orders')
  @CheckPolicies([AuthorizationActions.Create, Sections.ADMIN])
  orders(@GetOrgFromRequest() org: Organization, @Query('id') id?: string) {
    return this._paymentOrderService.list(
      org.id,
      typeof id === 'string' ? id : undefined
    );
  }
}
