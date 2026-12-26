import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The PDF report tests: `pnpm test:reports`. The database ones run only with
// REPORTS_TEST_DATABASE_URL set to a throwaway Postgres database that has the
// schema (prisma db push). Nothing calls a platform
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.reports.spec.ts',
      'apps/backend/src/**/*.reports.spec.ts',
      'apps/frontend/src/components/reports/*.spec.ts',
    ],
    fileParallelism: false,
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/database/prisma/reports/**',
        'libraries/nestjs-libraries/src/dtos/reports/**',
        'apps/backend/src/api/routes/reports.controller.ts',
      ],
      exclude: ['**/*.spec.ts', '**/test.reports.*.ts'],
    },
  },
});
