import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The Inbox tests: `pnpm test:inbox`. The repository ones run only with
// INBOX_TEST_DATABASE_URL set to a throwaway Postgres database that has the
// schema (prisma db push)
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*inbox*.spec.ts',
      'apps/backend/src/**/*inbox*.spec.ts',
      'apps/frontend/src/components/inbox/*.spec.ts',
    ],
  },
});
