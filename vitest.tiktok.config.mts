import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The TikTok posting screen (Content Sharing Guidelines): `pnpm test:tiktok`.
// TikTok is always faked
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/nestjs-libraries/src/**/*.tiktok.spec.ts',
      'apps/frontend/src/components/new-launch/**/*.tiktok.spec.ts',
    ],
    fileParallelism: false,
    // some imports build a database client. Never the developer's own database
    env: { DATABASE_URL: 'postgres://localhost:5432/unused' },
    coverage: {
      include: [
        'libraries/nestjs-libraries/src/dtos/posts/providers-settings/tiktok.rules.ts',
        'libraries/nestjs-libraries/src/dtos/posts/providers-settings/tiktok.dto.ts',
        'libraries/nestjs-libraries/src/integrations/social/tiktok.creator.ts',
      ],
    },
  },
});
