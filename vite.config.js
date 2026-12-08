import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  root: resolve(__dirname, 'client'),
  publicDir: resolve(__dirname, 'client/public'),
  base: '/',
  build: {
    outDir: resolve(__dirname, 'dist/client'),
    emptyOutDir: true,
    target: 'chrome109',
    cssTarget: 'chrome109',
    minify: 'esbuild',
    sourcemap: false,
    assetsInlineLimit: 4096,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'client/index.html'),
        teacher: resolve(__dirname, 'client/teacher.html'),
      },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  esbuild: {
    target: 'chrome109',
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true,
      },
      '/api': {
        target: 'http://localhost:3000',
      },
    },
  },
});
