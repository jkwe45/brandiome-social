import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The analytics tests: `pnpm test:analytics`. The repository ones run only with
// ANALYTICS_TEST_DATABASE_URL set to a throwaway Postgres database that has the
// schema (prisma db push). Nothing calls a platform
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/helpers/src/analytics/*.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/analytics/*.spec.ts',
      'libraries/nestjs-libraries/src/integrations/social/*.followers.spec.ts',
      'libraries/nestjs-libraries/src/integrations/social/meta.day.spec.ts',
      'apps/frontend/src/components/launches/calendar.scroll.spec.ts',
      'apps/frontend/src/components/platform-analytics/*.spec.ts',
    ],
    fileParallelism: false,
  },
});
