import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dev: /api is proxied to the local game server (npm run dev in server/).
// Prod (native bundles): set VITE_API_URL to the hosted API, e.g.
//   https://<VM_PUBLIC_IP>.sslip.io
// Prod (web): leave VITE_API_URL unset — the client calls same-origin
//   /api paths and Caddy reverse-proxies them to the server (deploy/).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  build: {
    outDir: 'dist',
  },
});
