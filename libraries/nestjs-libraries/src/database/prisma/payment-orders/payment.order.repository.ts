import { Injectable } from '@nestjs/common';
import { PaymentOrder, Prisma } from '@prisma/client';
import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import type { GrantState } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.rules';

export type OrderTx = Prisma.TransactionClient;

const HISTORY_SIZE = 50;

// all a buyer is shown of an order
const PUBLIC_FIELDS = {
  id: true,
  plan: true,
  period: true,
  amount: true,
  currency: true,
  status: true,
  createdAt: true,
  paidAt: true,
  coversUntil: true,
  receiptUrl: true,
} satisfies Prisma.PaymentOrderSelect;

@Injectable()
export class PaymentOrderRepository {
  constructor(
    private _order: PrismaRepository<'paymentOrder'>,
    private _accessGrant: PrismaRepository<'accessGrant'>,
    private _transaction: PrismaTransaction
  ) {}

  transaction<T>(run: (tx: OrderTx) => Promise<T>) {
    return this._transaction.model.$transaction(run);
  }

  findById(id: string) {
    return this._order.model.paymentOrder.findUnique({ where: { id } });
  }

  // the update takes the row lock, the read after it sees what others left
  async lockOrder(tx: OrderTx, id: string) {
    await tx.paymentOrder.updateMany({
      where: { id },
      data: { updatedAt: new Date() },
    });
    return tx.paymentOrder.findUniqueOrThrow({ where: { id } });
  }

  // locks the organization row, as replaceAccess does, and reads what the
  // grant rules need
  async lockOrganization(
    tx: OrderTx,
    organizationId: string,
    now: Date
  ): Promise<GrantState> {
    const org = await tx.organization.update({
      where: { id: organizationId },
      data: { updatedAt: new Date() },
      select: {
        deletedAt: true,
        subscription: { select: { deletedAt: true } },
        accessGrants: {
          where: {
            type: 'PLAN',
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { plan: true, expiresAt: true },
        },
      },
    });
    return {
      organizationDeleted: !!org.deletedAt,
      hasSubscription: !!org.subscription && !org.subscription.deletedAt,
      active: org.accessGrants[0] || null,
    };
  }

  countSince(tx: OrderTx, organizationId: string, since: Date) {
    return tx.paymentOrder.count({
      where: { organizationId, createdAt: { gte: since } },
    });
  }

  create(tx: OrderTx, data: Prisma.PaymentOrderUncheckedCreateInput) {
    return tx.paymentOrder.create({ data });
  }

  update(
    tx: OrderTx,
    id: string,
    data: Prisma.PaymentOrderUncheckedUpdateInput
  ) {
    return tx.paymentOrder.update({ where: { id }, data });
  }

  async providerOrderTaken(tx: OrderTx, providerOrderId: string, id: string) {
    return !!(await tx.paymentOrder.findFirst({
      where: { providerOrderId, id: { not: id } },
      select: { id: true },
    }));
  }

  // only an order still waiting can fail, a paid one stays paid
  fail(id: string) {
    return this._order.model.paymentOrder.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED' },
    });
  }

  findForOrganization(organizationId: string, id: string) {
    return this._order.model.paymentOrder.findFirst({
      where: { id, organizationId },
      select: PUBLIC_FIELDS,
    });
  }

  history(organizationId: string) {
    return this._order.model.paymentOrder.findMany({
      where: { organizationId, status: { not: 'PENDING' } },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_SIZE,
      select: PUBLIC_FIELDS,
    });
  }

  paidEnding(now: Date, until: Date) {
    return this._order.model.paymentOrder.findMany({
      where: {
        status: 'PAID',
        accessGrantId: { not: null },
        coversUntil: { gt: now, lte: until },
      },
    });
  }

  // One conditional update: of two parallel rounds only one gets to write. Not
  // claimed when anything else covers the time after the plan
  async claimReminder(order: PaymentOrder, now: Date) {
    const id = order.accessGrantId!;
    const { count } = await this._accessGrant.model.accessGrant.updateMany({
      where: {
        id,
        organizationId: order.organizationId,
        revokedAt: null,
        remindedAt: null,
        organization: {
          deletedAt: null,
          accessGrants: {
            none: {
              id: { not: id },
              revokedAt: null,
              OR: [
                { expiresAt: null },
                { expiresAt: { gt: order.coversUntil! } },
              ],
            },
          },
        },
      },
      data: { remindedAt: now },
    });
    return count === 1;
  }

  releaseReminder(accessGrantId: string) {
    return this._accessGrant.model.accessGrant.updateMany({
      where: { id: accessGrantId },
      data: { remindedAt: null },
    });
  }
}
