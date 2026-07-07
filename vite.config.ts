import { defineConfig } from 'vite';

export default defineConfig({
  base: '/Mark-e-Mark/domino-simulator/',
  server: {
    open: true,
  },
  build: {
    target: 'esnext',
  },
});
