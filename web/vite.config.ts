import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    // Vite blocks unrecognized Host headers by default (DNS-rebinding protection) — allow ngrok's
    // dev tunnel hosts so the app is reachable through a shared tunnel URL, not just localhost.
    allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.io', '.ngrok.app'],
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
