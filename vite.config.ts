/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

function clockstepApiDev(): import('vite').Plugin {
  return {
    name: 'clockstep-api-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0] ?? '';
        if (!pathname.startsWith('/api/')) {
          next();
          return;
        }
        void server
          .ssrLoadModule('/server/nodeHandler.ts')
          .then(async (loaded) => {
            const mod = loaded as { handleNode: (request: unknown, response: unknown) => Promise<void> };
            await mod.handleNode(req, res);
          })
          .catch((error: unknown) => {
            console.error(error);
            if (!res.writableEnded) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: 'API failed to load.' }));
            }
          });
      });
    },
  };
}

export default defineConfig({
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  plugins: [react(), clockstepApiDev()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
