import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// En développement, l'API Node (api/index.js) tourne dans le même serveur que Vite :
// une seule commande, `npm run dev`, comme sur Vercel.
function apiInDev() {
  return {
    name: 'nous-deux-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        const { default: handler } = await server.ssrLoadModule('/api/index.js');
        handler(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return { plugins: [react(), apiInDev()], server: { port: 3000 } };
});
