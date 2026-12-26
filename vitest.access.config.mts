import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// Staff access per client: `pnpm test:access`. The database ones run only with
// ACCESS_TEST_DATABASE_URL set to a throwaway Postgres database that has the
// schema (prisma db push). Outside services are always faked
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.access.spec.ts',
      'apps/backend/src/**/*.access.spec.ts',
      'apps/orchestrator/src/**/*.access.spec.ts',
      'apps/frontend/src/components/client-access/*.spec.ts',
    ],
    fileParallelism: false,
    // the route walk imports every controller, some build a database client on
    // import. Never the developer's own database
    env: {
      DATABASE_URL:
        process.env.ACCESS_TEST_DATABASE_URL ||
        'postgres://localhost:5432/unused',
    },
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/database/prisma/client-access/**',
        'apps/backend/src/services/auth/client-access/**',
      ],
      exclude: ['**/*.spec.ts', '**/test.access.db.ts'],
    },
  },
});
