import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The keyword auto-reply tests: `pnpm test:replies`. The database ones run only
// with REPLIES_TEST_DATABASE_URL set to a throwaway Postgres database that has
// the schema (prisma db push). Nothing calls a platform
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.replies.spec.ts',
      'libraries/helpers/src/**/*.replies.spec.ts',
    ],
    fileParallelism: false,
  },
});
