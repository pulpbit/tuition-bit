import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: {
    alias: {
      '@clerk/clerk-react': path.resolve(__dirname, 'preview/clerk-mock.tsx'),
    },
  },
  build: {
    outDir: path.resolve(__dirname, 'preview-dist'),
    emptyOutDir: true,
  },
});