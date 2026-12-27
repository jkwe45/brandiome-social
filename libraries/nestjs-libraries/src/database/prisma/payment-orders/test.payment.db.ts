// The real order services over the throwaway database
import { vi } from 'vitest';
import { setup } from '../access/test.billing.db';
import { PaymentOrderRepository } from './payment.order.repository';
import { PaymentOrderService } from './payment.order.service';
import { PaymentReminderService } from './payment.reminder.service';
import { PaymentSettlementService } from './payment.settlement.service';

export const paymentSetup = (url?: string) => {
  const ctx = setup(url);
  const model = { model: ctx.prisma } as any;
  const orders = new PaymentOrderRepository(model, model, model);
  const notifications = { sendEmail: vi.fn(async () => undefined) };
  return {
    ...ctx,
    orders,
    mail: notifications.sendEmail,
    checkout: new PaymentOrderService(orders),
    settlement: new PaymentSettlementService(
      orders,
      ctx.limits,
      ctx.access,
      notifications as any,
      { rewardOrder: vi.fn(async () => undefined) } as any
    ),
    reminders: new PaymentReminderService(
      orders,
      ctx.repository,
      notifications as any
    ),
  };
};

export const prodamusEnv = () => {
  process.env.BILLING_ENABLED = 'true';
  process.env.PRODAMUS_URL = 'https://demo.payform.ru';
  process.env.PRODAMUS_SECRET_KEY = 'fixture-key';
  process.env.PRODAMUS_MODE = 'on';
  process.env.FRONTEND_URL = 'https://app.example.test';
  process.env.NEXT_PUBLIC_BACKEND_URL = 'https://app.example.test/api/';
  process.env.EMAIL_FROM_ADDRESS = 'admin@example.test';
  delete process.env.BILLING_ADMIN_EMAIL;
  delete process.env.PRODAMUS_SYS;
  delete process.env.PRODAMUS_WEBHOOK_SECRET_KEY;
  delete process.env.STRIPE_PUBLISHABLE_KEY;
};
