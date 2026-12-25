import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminController } from './admin.controller';
import { AdminAccessController } from './admin.access.controller';
import { AnnouncementsController } from './announcements.controller';
import { BillingController } from './billing.controller';
import { PostsController } from './posts.controller';
import { SettingsController } from './settings.controller';
import { UsersController } from './users.controller';

// Hiding a menu is not access control: every endpoint the admin interface
// calls has to refuse everyone else by itself

// no services: an endpoint that gets past its check fails on them
const bare = (Controller: any) => new Controller(...Array(12).fill({}));
const statusOf = async (call: () => unknown) => {
  try {
    await call();
  } catch (err) {
    return err instanceof HttpException ? err.getStatus() : err;
  }
  return 'allowed';
};

const endpoints: [any, string[]][] = [
  [AdminController, ['listErrors', 'listPlatforms', 'getStats']],
  [
    AdminAccessController,
    [
      'listOrganizations',
      'getOrganization',
      'setAccess',
      'revokeAccess',
      'getFreePlan',
      'saveFreePlan',
      'listInvites',
      'createInvite',
      'revokeInvite',
    ],
  ],
  [AnnouncementsController, ['createAnnouncement', 'deleteAnnouncement']],
  [
    BillingController,
    [
      'getCharges',
      'getGrantedCredits',
      'getCreditsUsage',
      'grantCredits',
      'refundCharges',
      'cancelSubscription',
      'couponInfo',
      'applyCoupon',
      'cancelCoupon',
      'addSubscription',
    ],
  ],
  [SettingsController, ['addTeamMember']],
  [
    UsersController,
    ['getImpersonate', 'setImpersonate', 'switchUser', 'sendDeletionLink'],
  ],
  [PostsController, ['getPostGroupDebugExport']],
];

// the user is not always the first argument
const userAt: Record<string, number> = {
  'PostsController.getPostGroupDebugExport': 1,
  'BillingController.addSubscription': 1,
};

describe('admin endpoints', () => {
  const user = { id: 'u', isSuperAdmin: false };

  for (const [Controller, methods] of endpoints) {
    for (const method of methods) {
      const name = `${Controller.name}.${method}`;
      it(`${name} answers 403 to an ordinary user`, async () => {
        const controller = bare(Controller);
        // each argument can stand for a request
        const args: any[] = Array.from({ length: 6 }, () => ({
          cookies: {},
          headers: {},
        }));
        args[userAt[name] || 0] = user;

        expect(await statusOf(() => controller[method](...args))).toBe(403);
      });
    }
  }
});
