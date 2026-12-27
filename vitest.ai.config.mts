import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The AI tests: `pnpm test:ai`. The database ones run only with
// AI_TEST_DATABASE_URL set to a throwaway Postgres database that has the schema
// (prisma db push). No test calls an AI provider
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.ai.spec.ts',
      'libraries/helpers/src/**/*.ai.spec.ts',
      'apps/backend/src/**/*.ai.spec.ts',
      'apps/frontend/src/components/**/*.ai.spec.ts',
    ],
    fileParallelism: false,
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/ai/**',
        'libraries/nestjs-libraries/src/database/prisma/ai-usage/**',
        'libraries/helpers/src/utils/ai.mode.ts',
      ],
      exclude: ['**/*.spec.ts'],
    },
  },
});
