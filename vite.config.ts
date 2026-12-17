import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

// Номер сборки — из GitHub Actions (run_number), локально 0
const build = process.env.BUILD_NUMBER ?? '0'

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(`1.0.${build}`) },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'Padel Rating',
        short_name: 'Padel Rating',
        description: 'Рейтинг игроков в падел: игры на 4 и турниры',
        lang: 'ru',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F0EEE9',
        theme_color: '#0B2545',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
} as any)
