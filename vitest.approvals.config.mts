import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The client approval tests: `pnpm test:approvals`. The database ones run only
// with APPROVALS_TEST_DATABASE_URL set to a throwaway Postgres database that has
// the schema (prisma db push). Nothing calls a platform
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.approvals.spec.ts',
      'apps/backend/src/**/*.approvals.spec.ts',
      'apps/orchestrator/src/**/*.approvals.spec.ts',
      'apps/frontend/src/components/approvals/*.spec.ts',
    ],
    fileParallelism: false,
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/database/prisma/approvals/**',
        'libraries/nestjs-libraries/src/dtos/approvals/**',
        'apps/backend/src/api/routes/*approvals.controller.ts',
      ],
      exclude: ['**/*.spec.ts', '**/test.approvals.db.ts'],
    },
  },
});
