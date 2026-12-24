import type { Plugin } from 'vite';
import texts from '../data/textEnglish.json' with { type: 'json' };
import firebase from '../firebase.json' with { type: 'json' };

/** The headers Firebase Hosting sends for a path. Knows the two kinds of rules used here: exact paths, and all below one. */
export function headersFor(path: string): Map<string, string> {
  const applies = (source: string): boolean =>
    source.endsWith('**') ? path.startsWith(source.slice(0, -2)) : source === path;
  return new Map(
    firebase.hosting[0]!.headers
      .filter(({ source }) => applies(source))
      .flatMap(({ headers }) => headers.map(({ key, value }): [string, string] => [key, value])),
  );
}

/** Makes `npm run preview` answer with the headers of the real site, so a page they break shows here. */
export function hostingHeaders(): Plugin {
  return {
    name: 'hosting-headers',
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const { url = '/' } = request as { url?: string };
        const { pathname } = new URL(url, 'http://localhost');
        for (const [key, value] of headersFor(pathname)) response.setHeader(key, value);
        next();
      });
    },
  };
}

/** The security policy for the page itself. Browsers ignore `frame-ancestors` there, so it is left out. */
export function pagePolicy(): string {
  return headersFor('/').get('Content-Security-Policy')!
    .split('; ')
    .filter((rule) => !rule.startsWith('frame-ancestors'))
    .join('; ');
}

/** Puts the security policy into the built page, because GitHub Pages cannot send headers. */
export function policyInPage(): Plugin {
  return {
    name: 'policy-in-page',
    // The development server needs inline styles, which the policy forbids.
    apply: 'build',
    transformIndexHtml: () => [{
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: pagePolicy() },
      injectTo: 'head-prepend',
    }],
  };
}

/**
 * Puts the title, the description and the tags for link previews into the page, so they are there
 * before any script runs, and writes the files search engines ask for. The parts that need a full
 * address are left out until `siteUrl` in data/settings.json is filled in.
 */
export function siteInfo(siteUrl: string): Plugin {
  const title = texts['app.title'];
  const description = texts['app.description'];
  const at = (path: string): string => new URL(path, siteUrl).href;
  const meta = (key: 'name' | 'property', name: string, content: string) =>
    ({ tag: 'meta', attrs: { [key]: name, content }, injectTo: 'head' as const });
  return {
    name: 'site-info',
    transformIndexHtml: () => [
      { tag: 'title', children: title, injectTo: 'head' as const },
      meta('name', 'description', description),
      meta('property', 'og:type', 'website'),
      meta('property', 'og:title', title),
      meta('property', 'og:description', description),
      ...(siteUrl === '' ? [] : [
        { tag: 'link', attrs: { rel: 'canonical', href: at('.') }, injectTo: 'head' as const },
        meta('property', 'og:url', at('.')),
        meta('property', 'og:image', at('pwa-512x512.png')),
      ]),
    ],
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /'];
      if (siteUrl !== '') {
        robots.push(`Sitemap: ${at('sitemap.xml')}`);
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${at('.')}</loc></url></urlset>\n`,
        });
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots.join('\n')}\n` });
    },
  };
}
