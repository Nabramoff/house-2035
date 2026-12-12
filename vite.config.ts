import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://nabramoff.github.io/house-2035/
export default defineConfig({
  base: '/house-2035/',
  plugins: [react()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2500,
  },
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
});
