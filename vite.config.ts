import { defineConfig } from 'vitest/config';

// base: Pages altında alt yolda yayın için ortam değişkeniyle ayarlanır (TD-13).
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  build: { target: 'es2022', sourcemap: false },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
