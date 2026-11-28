import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// СТО живе за адресою /sto/ того самого сайту (див. tools/build.sh і netlify.toml)
export default defineConfig({
  base: '/sto/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5174 },
});
