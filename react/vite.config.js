import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import cssInjectedByJsPlugin from 'vite-plugin-css-injected-by-js';
import { fileURLToPath } from 'node:url';

/*
 * The island build produces exactly two things inside frontend/react/dist:
 *   studnt-react.js   — the whole React layer (CSS included)
 *
 * Existing pages load it with a single <script type="module"> tag. There is no
 * dev server on purpose: the islands mount into vanilla pages, so the honest
 * workflow is `npm run watch` here plus the normal static server on :5500.
 */
export default defineConfig({
  plugins: [react(), cssInjectedByJsPlugin()],
  base: './',
  define: {
    __ISLAND_VERSION__: JSON.stringify('0.1.0')
  },
  build: {
    outDir: '../frontend/react/dist',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input: fileURLToPath(new URL('./src/main.jsx', import.meta.url)),
      output: {
        format: 'es',
        entryFileNames: 'studnt-react.js',
        chunkFileNames: 'studnt-react-[name].js',
        assetFileNames: 'studnt-react.[ext]'
      }
    }
  }
});
