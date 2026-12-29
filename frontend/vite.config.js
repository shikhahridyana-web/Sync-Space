import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Include non-manifest public icons so offline installs always keep the tab icon and iOS touch icon.
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'SyncSpace',
        short_name: 'SyncSpace',
        description: 'Real-time faculty availability, smart office-hour queues, and scheduled meetings.',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        background_color: '#ECF2F0',
        theme_color: '#0F666C',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Offline SPA fallback ensures deep links like /cabin/10 reload index.html during corridor Wi-Fi drops.
        navigateFallback: '/index.html',
        // Exclude API and health routes so backend requests never receive cached HTML instead of JSON errors.
        navigateFallbackDenylist: [/^\/api\//, /^\/health$/],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        runtimeCaching: [
          {
            // Cache Google Fonts CSS so DM Sans and IBM Plex Mono remain styled when campus Wi-Fi fluctuates.
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-css-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Cache Google Fonts binary files locally for instant repeat loads without network dependency.
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      // Enable manifest and service worker generation in dev so Step A3 checks can inspect them on localhost.
      devOptions: {
        enabled: true,
      },
    }),
  ],
})
