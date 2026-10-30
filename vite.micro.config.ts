import { defineConfig } from 'vite';

export default defineConfig({
  base: '/little-garage/runtime/',
  build: {
    outDir: 'dist/little-garage/runtime',
    emptyOutDir: false,
    lib: {
      entry: 'src/microfrontend.ts',
      formats: ['es'],
      fileName: () => 'little-garage.js',
    },
    rollupOptions: {
      output: {
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
