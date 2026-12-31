import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import pagefind from 'astro-pagefind';
import { wikiLinksPlugin } from './src/lib/wiki-links.ts';

export default defineConfig({
  site: 'https://776f6c6e6f.org',
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'pl'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [
    sitemap({
      filter: (page) =>
        !page.includes('/h/') &&
        !page.includes('/rozdzial/') &&
        !page.includes('/pl/links') &&
        !page.includes('/admin/') &&
        !page.includes('/stats/') &&
        !page.includes('/cookies/') &&
        !page.includes('/privacy/'),
    }),
    react(),
    mdx(),
    pagefind(),
  ],
  // Astro 7: domyslny procesor markdown to satteri (bez pluginow remark); unified() zachowuje pipeline remark z v5
  markdown: {
    processor: unified({
      remarkPlugins: [wikiLinksPlugin],
    }),
  },
  image: {
    service: {
      entrypoint: 'astro/assets/services/sharp',
    },
  },
  // v7 kompresuje HTML agresywniej (gubi spacje miedzy <strong>/<a> a tekstem); v5 je zachowywal
  compressHTML: false,
  output: 'static',
  server: { port: 4325 },
});
