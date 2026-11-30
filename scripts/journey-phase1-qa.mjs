// Loopback-only UI preview. No env file, production middleware or credentials loaded.
// Fixtures are supplied exclusively by qa/journey-phase1.playwright.mjs.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const server = await createServer({ configFile: false, root: process.cwd(), envFile: false,
  plugins: [react()], server: { host: '127.0.0.1', port: 5185, strictPort: true } });
await server.listen();
console.log('Journey Phase 1 local QA: http://127.0.0.1:5185');
