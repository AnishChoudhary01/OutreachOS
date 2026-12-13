import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  root: fileURLToPath(new URL('./', import.meta.url)),
  envDir: fileURLToPath(new URL('../../', import.meta.url)),
  envPrefix: 'VITE_', // Only explicitly public variables are exposed to browser code.
  plugins: [react()],
  server: { port: 5173 },
});
