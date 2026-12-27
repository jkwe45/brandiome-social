import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The referral programme: `pnpm test:referrals`. The database ones run only
// with REFERRALS_TEST_DATABASE_URL set to a throwaway Postgres database that
// has the schema (prisma db push). Nothing calls an external service
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.referrals.spec.ts',
      'apps/backend/src/**/*.referrals.spec.ts',
      'apps/orchestrator/src/**/*.referrals.spec.ts',
      'apps/frontend/src/**/*.referrals.spec.ts',
    ],
    fileParallelism: false,
    // some imports build a database client. Never the developer's own database
    env: { DATABASE_URL: 'postgres://localhost:5432/unused' },
    coverage: {
      include: [
        'libraries/helpers/src/utils/referral.ts',
        'libraries/nestjs-libraries/src/database/prisma/referrals/**',
        'libraries/nestjs-libraries/src/dtos/referrals/**',
        'apps/backend/src/api/routes/*referrals.controller.ts',
        'apps/frontend/src/referral.visit.ts',
      ],
      exclude: ['**/*.spec.ts', '**/test.referral.db.ts'],
    },
  },
});
