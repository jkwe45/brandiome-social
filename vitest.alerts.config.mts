import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The failure alert and channel health tests: `pnpm test:alerts`. The database
// ones run only with ALERTS_TEST_DATABASE_URL set to a throwaway Postgres
// database that has the schema (prisma db push). Telegram is always faked
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.alerts.spec.ts',
      'apps/backend/src/**/*.alerts.spec.ts',
      'apps/orchestrator/src/**/*.alerts.spec.ts',
      'apps/frontend/src/components/channel-health/*.spec.ts',
      'apps/frontend/src/components/notifications/*.spec.ts',
    ],
    fileParallelism: false,
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/database/prisma/channel-health/**',
        'libraries/nestjs-libraries/src/services/telegram-alerts/**',
        'libraries/nestjs-libraries/src/dtos/channel-health/**',
        'apps/backend/src/api/routes/*channel-health.controller.ts',
        'apps/backend/src/api/routes/public.telegram.alerts.controller.ts',
        'libraries/react-shared-libraries/src/translation/localize.notification*.ts',
      ],
      exclude: ['**/*.spec.ts', '**/test.alerts.db.ts'],
    },
  },
});
