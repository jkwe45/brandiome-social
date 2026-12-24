import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// The VK tests: `pnpm test:vk`. They never call the VK API
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: ['libraries/nestjs-libraries/src/**/vk*.spec.ts'],
  },
});
