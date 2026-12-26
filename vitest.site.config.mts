import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The second address of the app (RU_FRONTEND_URL): `pnpm test:site`. Redis and
// the backend are faked, nothing calls a platform
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: [
      'libraries/helpers/src/**/*.site.spec.ts',
      'libraries/nestjs-libraries/src/**/*.site.spec.ts',
      'apps/backend/src/**/*.site.spec.ts',
      'apps/frontend/src/**/*.site.spec.ts',
    ],
    fileParallelism: false,
    // some imports build a database client. Never the developer's own database
    env: { DATABASE_URL: 'postgres://localhost:5432/unused' },
    coverage: {
      include: [
        'libraries/helpers/src/subdomain/site.ts',
        'apps/frontend/src/proxy.ts',
        'apps/backend/src/api/routes/site.login.controller.ts',
        'apps/frontend/src/components/launches/callback.params.ts',
        'apps/backend/src/services/auth/client-access/connect.state.ts',
      ],
    },
  },
});
