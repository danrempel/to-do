/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { minimal2023Preset } from '@vite-pwa/assets-generator/config';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Shown in Settings (src/lib/version.ts). Cloudflare's builds name the commit in
// WORKERS_CI_COMMIT_SHA; elsewhere git is asked, and a build without either still works.
const APP_VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
function buildCommit(): string {
  if (process.env.WORKERS_CI_COMMIT_SHA) return process.env.WORKERS_CI_COMMIT_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

// The app icon's background (public/icon.svg). The maskable (Android) and Apple icons are the
// icon filled edge to edge with it, rather than the default small icon on white.
const ICON_BG = '#1f2933';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_COMMIT__: JSON.stringify(buildCommit()),
    __APP_BUILT__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      pwaAssets: {
        image: 'public/icon.svg',
        preset: {
          ...minimal2023Preset,
          maskable: { sizes: [512], padding: 0, resizeOptions: { background: ICON_BG } },
          apple: { sizes: [180], padding: 0, resizeOptions: { background: ICON_BG } },
        },
        injectThemeColor: false, // index.html and theme.ts manage <meta name="theme-color">
      },
      manifest: {
        name: 'Todo',
        short_name: 'Todo',
        description: 'A private, end-to-end encrypted to-do list.',
        // Some system bars only ever use this fixed color: Chrome's Android navigation bar, and
        // Firefox's status bar for installed apps. A neutral dark gray (the Dark theme's
        // background) suits every theme; where a browser allows it, theme.ts sets bars live.
        theme_color: '#15171c',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        // Listed by hand (the generated ones plus a monochrome icon), so Android can theme the icon
        // where it supports that; the files are made by pwaAssets above, except the monochrome one.
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
        // Long-press the installed app's icon (Android) or right-click it in the taskbar or Start
        // (Windows) for these; src/lib/launch.ts reads them. Icons from public/shortcuts/*.svg.
        shortcuts: [
          { name: 'New task', short_name: 'New task', url: '/?new=1', icons: [{ src: 'shortcuts/new.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'My Day', short_name: 'My Day', url: '/?view=myday', icons: [{ src: 'shortcuts/myday.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Today', short_name: 'Today', url: '/?view=today', icons: [{ src: 'shortcuts/today.png', sizes: '192x192', type: 'image/png' }] },
        ],
        // Share to Todo: the app appears in the system share sheet once installed (src/lib/share.ts)
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'files', accept: ['*/*', 'image/*', 'video/*', 'audio/*', 'text/*', 'application/pdf'] }],
          },
        },
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2,wav}'],
        navigateFallback: '/index.html',
        // the API is served by the Worker, never from the cache
        // the Microsoft sign-in answer page must load as itself, with its ?code=...
        navigateFallbackDenylist: [/^\/api\//, /^\/ms-signin\//],
        // shows notifications sent while the app is closed (src/lib/push.ts)
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'node',
  },
});
