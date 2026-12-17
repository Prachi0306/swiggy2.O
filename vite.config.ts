import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function injectApiPreconnectPlugin(): Plugin {
  return {
    name: 'inject-api-preconnect',
    transformIndexHtml(html) {
      const raw = (process.env.VITE_API_BASE_URL ?? '').trim();
      if (!raw) return html;
      try {
        const origin = new URL(raw).origin;
        return html.replace(
          '</head>',
          `    <link rel="dns-prefetch" href="${origin}" />\n    <link rel="preconnect" href="${origin}" crossorigin />\n  </head>`
        );
      } catch {
        return html;
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), injectApiPreconnectPlugin()],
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
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => {
            if ('writeHead' in res && !res.headersSent) {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  error:
                    'Backend API server on port 3001 is offline. Ensure "npm run server" is running.',
                })
              );
            }
          });
        },
      },
    },
  },
});
