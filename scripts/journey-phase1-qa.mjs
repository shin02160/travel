// Loopback-only UI preview. No env file, production middleware or credentials loaded.
// Fixtures are supplied exclusively by qa/journey-phase1.playwright.mjs.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const server = await createServer({ configFile: false, root: process.cwd(), envFile: false,
  cacheDir: 'node_modules/.vite-journey-qa', optimizeDeps: { include: ['leaflet'] },
  plugins: [react()], server: { host: '127.0.0.1', port: Number(process.env.JOURNEY_QA_PORT) || 5185, strictPort: true } });
await server.listen();
console.log(`Journey local QA: ${server.resolvedUrls.local[0]}`);
