import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

function siteBase(): string {
  const raw = process.env.VITE_BASE?.trim()
  if (!raw || raw === '.' || raw === './') return './'
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`
  return withSlash.endsWith('/') ? withSlash : `${withSlash}/`
}

export default defineConfig(() => {
  const base = siteBase()
  const icon = (file: string) => `${base}${file}`
  return {
    base,
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
    },
    plugins: [
      react(),
      VitePWA({
        injectRegister: null,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'icons/*.png'],
        manifest: {
          name: 'Vitrola',
          short_name: 'Vitrola',
          description: 'Sua discoteca pessoal. A rede só é usada enquanto a música toca.',
          lang: 'pt-BR',
          dir: 'ltr',
          id: base,
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'any',
          background_color: '#14111f',
          theme_color: '#14111f',
          categories: ['music', 'entertainment'],
          icons: [
            { src: icon('icons/icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: icon('icons/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: icon('icons/icon-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          share_target: {
            action: base,
            method: 'GET',
            enctype: 'application/x-www-form-urlencoded',
            params: { title: 'title', text: 'text', url: 'url' },
          },
          shortcuts: [
            { name: 'Colar link', short_name: 'Colar', url: `${base}?colar=1` },
            { name: 'Favoritas', short_name: 'Favoritas', url: `${base}?ver=favoritas` },
          ],
        },
        workbox: {
          cacheId: 'vitrola-v10',
          clientsClaim: true,
          skipWaiting: true,
          cleanupOutdatedCaches: true,
          navigateFallback: `${base}index.html`,
          globPatterns: ['**/*.{js,css,html,svg,woff2,png,webmanifest,ico,json}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/i\.ytimg\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'capas-vitrola',
                expiration: { maxEntries: 20000, maxAgeSeconds: 60 * 60 * 24 * 120 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
    ],
  }
})
