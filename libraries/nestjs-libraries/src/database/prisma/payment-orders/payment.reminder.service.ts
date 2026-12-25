import { Injectable, Logger } from '@nestjs/common';
import { PaymentOrder } from '@prisma/client';
import { AccessRepository } from '@gitroom/nestjs-libraries/database/prisma/access/access.repository';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { reminderEmail } from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.reminder.email';
import { PaymentOrderRepository } from './payment.order.repository';

const DAYS_AHEAD = 3;
const DAY = 24 * 60 * 60 * 1000;

// A bought plan does not renew by itself: its owner is written once before it
// ends
@Injectable()
export class PaymentReminderService {
  constructor(
    private _orders: PaymentOrderRepository,
    private _accessRepository: AccessRepository,
    private _notificationService: NotificationService
  ) {}

  async remindEnding(now = new Date()) {
    const due = await this._orders.paidEnding(
      now,
      new Date(now.getTime() + DAYS_AHEAD * DAY)
    );
    for (const order of due) {
      await this.remind(order, now);
    }
  }

  private async remind(order: PaymentOrder, now: Date) {
    if (!(await this._orders.claimReminder(order, now))) {
      return;
    }
    try {
      const email = await this._accessRepository.getOwnerEmail(
        order.organizationId
      );
      if (!email) {
        return;
      }
      const { subject, html } = reminderEmail(
        order.language,
        order.coversUntil!,
        `${process.env.FRONTEND_URL}/billing`
      );
      await this._notificationService.sendEmail(email, subject, html);
    } catch (err) {
      // the next round tries again
      await this._orders.releaseReminder(order.accessGrantId!);
      new Logger('Prodamus').error(`Could not remind about order ${order.id}`);
    }
  }
}
