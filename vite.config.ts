import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import settings from './data/settings.json' with { type: 'json' };
import texts from './data/textEnglish.json' with { type: 'json' };
import { hostingHeaders, policyInPage, siteInfo } from './scripts/hosting.ts';

export default defineConfig({
  // Relative, so the same build works at any address, such as a folder on GitHub Pages.
  base: './',
  // Small fonts would otherwise go into the CSS as data: links, which the security policy blocks.
  build: { outDir: 'deploy', assetsInlineLimit: 0 },
  plugins: [
    siteInfo(settings.siteUrl),
    hostingHeaders(),
    policyInPage(),
    VitePWA({
      // The player decides when to update; src/pwa.ts registers the worker and asks.
      registerType: 'prompt',
      injectRegister: false,
      includeManifestIcons: false,
      workbox: {
        // The licenses have to come along: without them a link to the file would open the game instead.
        globPatterns: ['**/*.{html,js,css,woff2,svg,png,ico,webp}', 'THIRD_PARTY_NOTICES.txt'],
        // The largest pictures of the map are over a megabyte each. They are fetched once and then work offline.
        maximumFileSizeToCacheInBytes: 4_000_000,
        // The game has no text in these scripts. And the fine slopes of Europe weigh 5 MB, which only High and Ultra need.
        globIgnores: ['**/*-cyrillic-*', '**/*-greek-*', '**/*-vietnamese-*', '**/inset-*.webp'],
        // So they are kept from the first time that they are used. Eight belong together, and the names change with what is in them.
        runtimeCaching: [{
          urlPattern: /\/inset-[xy]-\d-[\w-]+\.webp$/,
          handler: 'CacheFirst',
          options: { cacheName: 'inset', expiration: { maxEntries: 8 } },
        }],
      },
      manifest: {
        // Counted from the start of the domain, which GitHub Pages shares between all projects of an account.
        id: '/eastern-front/',
        name: texts['app.title'],
        short_name: texts['app.title'],
        description: texts['app.description'],
        lang: 'en',
        categories: ['games'],
        theme_color: '#161a19',
        background_color: '#161a19',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    include: ['{src,data,scripts}/**/*.test.ts', 'desktop/lib/*.test.js'],
    // The machine that publishes the game is several times slower than the one it is made on.
    ...(process.env.CI ? { testTimeout: 30_000, hookTimeout: 60_000 } : {}),
  },
});
