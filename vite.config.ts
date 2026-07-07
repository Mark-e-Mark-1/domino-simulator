import { defineConfig } from 'vite';

export default defineConfig({
  base: '/domino-simulator/',
  server: {
    open: true,
  },
  build: {
    target: 'esnext',
  },
});
