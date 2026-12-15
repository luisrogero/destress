/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base: the same build works from the domain root and from the
// GitHub Pages repository subpath. Routing is hash-based for the same reason.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 2000,
    // Recorded audio is always a separate file, fetched when a game loads it, never inlined in the home's JS.
    assetsInlineLimit: (file) => (/\.(mp3|m4a|wav)$/.test(file) ? false : undefined),
    // Each engine in its own chunk, downloaded only by the games that use it.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'phaser', test: /[\\/]node_modules[\\/]phaser[\\/]/ },
            { name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
