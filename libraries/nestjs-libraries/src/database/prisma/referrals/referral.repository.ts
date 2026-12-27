import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

export type ReferralTx = Prisma.TransactionClient;

// The tables have plain id columns: the ledger outlives what it was made for
@Injectable()
export class ReferralRepository {
  constructor(
    private _partner: PrismaRepository<'referralPartner'>,
    private _attribution: PrismaRepository<'referralAttribution'>,
    private _entry: PrismaRepository<'referralEntry'>,
    private _order: PrismaRepository<'paymentOrder'>,
    private _userOrg: PrismaRepository<'userOrganization'>,
    private _organization: PrismaRepository<'organization'>,
    private _transaction: PrismaTransaction
  ) {}

  transaction<T>(run: (tx: ReferralTx) => Promise<T>) {
    return this._transaction.model.$transaction(run);
  }

  partnerOfOrganization(organizationId: string) {
    return this._partner.model.referralPartner.findUnique({
      where: { organizationId },
    });
  }

  partnerById(id: string) {
    return this._partner.model.referralPartner.findUnique({ where: { id } });
  }

  partnerByCode(code: string) {
    return this._partner.model.referralPartner.findUnique({ where: { code } });
  }

  // a taken code or a second request creates nothing
  addPartner(organizationId: string, code: string) {
    return this._partner.model.referralPartner.createMany({
      data: [{ organizationId, code }],
      skipDuplicates: true,
    });
  }

  disablePartner(id: string, disabledById: string) {
    return this._partner.model.referralPartner.updateMany({
      where: { id, disabledAt: null },
      data: { disabledAt: new Date(), disabledById },
    });
  }

  // the update takes the row lock: one exchange of a balance at a time
  lockPartner(tx: ReferralTx, id: string) {
    return tx.referralPartner.update({
      where: { id },
      data: { updatedAt: new Date() },
    });
  }

  async organizationActive(id: string) {
    return !!(await this._organization.model.organization.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    }));
  }

  async members(organizationId: string) {
    const rows = await this._userOrg.model.userOrganization.findMany({
      where: { organizationId },
      select: { user: { select: { id: true, email: true } } },
    });
    return rows.map((row) => row.user);
  }

  // one per organization, the first one stays
  addAttribution(data: Prisma.ReferralAttributionCreateManyInput) {
    return this._attribution.model.referralAttribution.createMany({
      data: [data],
      skipDuplicates: true,
    });
  }

  attributionOf(organizationId: string) {
    return this._attribution.model.referralAttribution.findUnique({
      where: { organizationId },
    });
  }

  attributions(partnerIds: string[]) {
    return this._attribution.model.referralAttribution.findMany({
      where: { partnerId: { in: partnerIds }, rejectReason: null },
      orderBy: { registeredAt: 'desc' },
      select: { id: true, partnerId: true, registeredAt: true },
    });
  }

  attributionsEndingAfter(
    after: Date,
    take: number,
    cursor?: string,
    partnerId?: string
  ) {
    return this._attribution.model.referralAttribution.findMany({
      where: {
        endsAt: { gt: after },
        ...(partnerId ? { partnerId } : {}),
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take,
      select: { id: true, organizationId: true },
    });
  }

  order(id: string) {
    return this._order.model.paymentOrder.findUnique({ where: { id } });
  }

  // paid orders of these organizations that have no reward yet
  async unrewardedOrders(organizationIds: string[]) {
    const orders = await this._order.model.paymentOrder.findMany({
      where: { organizationId: { in: organizationIds }, status: 'PAID' },
      select: { id: true },
    });
    const done = await this._entry.model.referralEntry.findMany({
      where: { orderId: { in: orders.map((o) => o.id) }, kind: 'REWARD' },
      select: { orderId: true },
    });
    const rewarded = new Set(done.map((entry) => entry.orderId));
    return orders.map((o) => o.id).filter((id) => !rewarded.has(id));
  }

  // unique per order and kind, so a repeat writes nothing
  addOrderEntry(data: Prisma.ReferralEntryCreateManyInput, tx?: ReferralTx) {
    return (tx || this._entry.model).referralEntry.createMany({
      data: [data],
      skipDuplicates: true,
    });
  }

  rewardOfOrder(tx: ReferralTx, orderId: string) {
    return tx.referralEntry.findUnique({
      where: { orderId_kind: { orderId, kind: 'REWARD' } },
    });
  }

  addEntry(tx: ReferralTx, data: Prisma.ReferralEntryUncheckedCreateInput) {
    return tx.referralEntry.create({ data });
  }

  // what of the balance can be spent now, in one currency
  async available(
    tx: ReferralTx,
    partnerId: string,
    currency: string,
    now: Date
  ) {
    const { _sum } = await tx.referralEntry.aggregate({
      where: {
        partnerId,
        currency,
        rejectReason: null,
        availableAt: { lte: now },
      },
      _sum: { amount: true },
    });
    return _sum.amount || 0;
  }

  entries(partnerIds: string[]) {
    return this._entry.model.referralEntry.findMany({
      where: { partnerId: { in: partnerIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
  }

  async partnersPage(page: number, pageSize: number) {
    const [total, partners] = await Promise.all([
      this._partner.model.referralPartner.count(),
      this._partner.model.referralPartner.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: page * pageSize,
        take: pageSize,
      }),
    ]);
    return { total, partners };
  }

  // name and owner of organizations, for the superadmin only
  organizations(ids: string[]) {
    return this._organization.model.organization.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        users: {
          where: { role: Role.SUPERADMIN },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { user: { select: { email: true } } },
        },
      },
    });
  }
}
