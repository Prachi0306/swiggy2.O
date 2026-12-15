import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    watch: {
      ignored: [
        '**/server/**',
        '**/server/data/**',
        '**/*.sqlite',
        '**/*.sqlite-wal',
        '**/*.sqlite-shm',
        '**/*.tsbuildinfo',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
