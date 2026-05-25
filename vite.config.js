import { defineConfig } from 'vite';
import { resolve } from 'path';
import { cpSync, existsSync, mkdirSync } from 'fs';

// Custom plugin to copy music/ directory to dist/ during build
function copyMusicPlugin() {
  return {
    name: 'copy-music',
    closeBundle() {
      const src = resolve(__dirname, 'music');
      const dest = resolve(__dirname, 'dist', 'music');
      if (existsSync(src)) {
        mkdirSync(dest, { recursive: true });
        cpSync(src, dest, { recursive: true });
        console.log('✅ Copied music/ → dist/music/');
      }
    },
  };
}

export default defineConfig({
  // GitHub Pages 部署路徑：https://toydoomer.github.io/ai-music/
  base: '/ai-music/',

  resolve: {
    alias: {
      '@strudel/web': resolve(__dirname, 'node_modules/@strudel/web/web.mjs'),
      '@strudel/core': resolve(__dirname, 'node_modules/@strudel/core'),
      '@strudel/webaudio': resolve(__dirname, 'node_modules/@strudel/webaudio'),
      '@strudel/soundfonts': resolve(__dirname, 'node_modules/@strudel/soundfonts'),
    },
  },

  // Multi-page 設定：同時打包 index.html 和 repl.html
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        repl: resolve(__dirname, 'repl.html'),
      },
    },
  },

  plugins: [copyMusicPlugin()],

  // 開發伺服器設定
  server: {
    port: 5174,
    open: false,
  },

  // 讓 optimizeDeps 預先打包 strudel 相關的模組，避免多重實體載入問題
  optimizeDeps: {
    include: [
      '@strudel/core',
      '@strudel/web',
      '@strudel/soundfonts',
      '@strudel/webaudio'
    ],
  },
});

