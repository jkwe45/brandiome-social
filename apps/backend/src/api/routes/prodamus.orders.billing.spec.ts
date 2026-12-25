import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProdamusOrderDto } from '@gitroom/nestjs-libraries/dtos/billing/prodamus.order.dto';
import { CHECK_POLICIES_KEY } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import { BillingController } from './billing.controller';
import { ProdamusBillingController } from './prodamus.billing.controller';

describe('Prodamus order endpoints', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it.each(['createOrder', 'orders'] as const)(
    '%s is for organization admins, as subscribing is',
    (method) => {
      const policies = (handler: object) =>
        Reflect.getMetadata(CHECK_POLICIES_KEY, handler);
      expect(policies(ProdamusBillingController.prototype[method])).toEqual(
        policies(BillingController.prototype.subscribe)
      );
    }
  );

  it('takes the organization from the session and ignores an id that is not text', async () => {
    const orders = { list: vi.fn(), create: vi.fn() };
    const controller = new ProdamusBillingController(orders as any);
    controller.orders({ id: 'org' } as any, ['a'] as any);
    expect(orders.list).toHaveBeenCalledWith('org', undefined);
  });

  const errors = (body: Record<string, unknown>) =>
    validateSync(plainToInstance(ProdamusOrderDto, body)).map(
      (error) => error.property
    );

  it('takes only plans, periods, currencies and languages it sells', () => {
    const good = {
      plan: 'PRO',
      period: 'YEARLY',
      currency: 'usd',
      language: 'en',
    };
    expect(errors(good)).toEqual([]);
    expect(
      errors({ plan: 'TEAM', period: 'DAILY', currency: 'eur', language: 'de' })
    ).toEqual(['plan', 'period', 'currency', 'language']);
  });

  it.each([
    ['admin', true, true],
    ['admin', false, false],
    ['off', true, false],
    ['on', false, true],
  ])(
    'the overview in mode %s, superadmin %s: buying %s',
    async (mode, isSuperAdmin, available) => {
      Object.assign(process.env, {
        BILLING_ENABLED: 'true',
        PRODAMUS_URL: 'https://demo.payform.ru',
        PRODAMUS_SECRET_KEY: 'fixture',
        PRODAMUS_MODE: mode,
      });
      delete process.env.STRIPE_PUBLISHABLE_KEY;
      const usage: Record<string, unknown> = {
        limits: {},
        access: [],
        period: {},
        usage: {},
      };
      const limits = {
        usage: vi.fn().mockResolvedValue(usage),
        getFreeSettings: vi.fn().mockResolvedValue(undefined),
      };
      const controller = new BillingController(
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        limits as any
      );
      const overview = await controller.overview(
        { id: 'org' } as any,
        { isSuperAdmin } as any
      );
      expect(overview.prodamus).toEqual({
        available,
        currencies: ['rub', 'usd'],
      });
      expect(overview.paymentsAvailable).toBe(false);
    }
  );
});
