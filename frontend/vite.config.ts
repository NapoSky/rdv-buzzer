import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import tailwindcss from '@tailwindcss/vite';
import autoprefixer from 'autoprefixer';

export default defineConfig({
  plugins: [react(), svgr(), tailwindcss()],
  build: {
    // Défaut de Vite, sauf Safari : les iPhone de 2016 s'arrêtent à iOS 15
    target: ['chrome107', 'edge107', 'firefox104', 'safari15.4'],
  },
  css: {
    postcss: {
      plugins: [autoprefixer()],
    },
  },
});
