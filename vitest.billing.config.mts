import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The billing and access tests: `pnpm test:billing`. The database ones run only
// with BILLING_TEST_DATABASE_URL set to a throwaway Postgres database that has
// the schema (prisma db push). Nothing calls a payment provider or a platform
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.billing.spec.ts',
      'apps/backend/src/**/*.billing.spec.ts',
      'apps/orchestrator/src/**/*.billing.spec.ts',
      'apps/frontend/src/components/**/*.billing.spec.ts',
    ],
    fileParallelism: false,
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/database/prisma/access/**',
        'libraries/nestjs-libraries/src/services/billing/**',
        'libraries/nestjs-libraries/src/services/payment/unavailable.payment.provider.ts',
        'libraries/nestjs-libraries/src/dtos/access/**',
        'libraries/nestjs-libraries/src/database/prisma/payment-orders/**',
        'libraries/nestjs-libraries/src/database/prisma/subscriptions/plan.prices.ts',
        'libraries/nestjs-libraries/src/services/payment/prodamus/**',
        'apps/backend/src/api/routes/prodamus.billing.controller.ts',
        'apps/backend/src/services/payment/raw.form.body.ts',
        'apps/frontend/src/components/billing/prodamus.logic.ts',
        'apps/backend/src/api/routes/*access.controller.ts',
        'apps/backend/src/services/auth/require.json.ts',
        'apps/orchestrator/src/activities/access.activity.ts',
      ],
      exclude: [
        '**/*.spec.ts',
        '**/test.billing.db.ts',
        '**/test.payment.db.ts',
      ],
    },
  },
});
