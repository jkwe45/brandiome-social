import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The Meta callback tests: `pnpm test:meta`. The database ones run only with
// META_TEST_DATABASE_URL set to a throwaway Postgres database that has the
// schema (prisma db push). Nothing calls Meta
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/meta.*.spec.ts',
      'apps/backend/src/**/meta.*.spec.ts',
    ],
  },
});
