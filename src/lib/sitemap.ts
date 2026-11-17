import { PROFILE_SLUG_PATTERN } from '@/lib/core/contracts';
import { postRoute } from '@/lib/content';

const KINDS = ['posts', 'resources', 'pages'] as const;
type Kind = (typeof KINDS)[number];
const PAGE_SIZE = 100;
const MAX_ENTRIES = 50_000;
const MAX_BYTES = 50 * 1024 * 1024;
const TTL_MS = 300_000;
const MAX_CACHE = 64;
const MAX_INFLIGHT = 8;
const STATIC_PATHS = [
  '/',
  '/posts/',
  '/resources/',
  '/pages/',
  '/categories/',
  '/community/',
  '/channels/',
];

interface ContentPage {
  data: { slug: string; type: string; author: { slug: string } }[];
  meta: { pagination: { totalItems: number; totalPages: number } };
}
type List = (query: { page: number; perPage: number }) => Promise<ContentPage>;
/** Only the anonymous contract reads used by the crawler projection. */
export interface SitemapClient {
  posts: List;
  resources: List;
  pages: List;
  terms: (
    taxonomy: 'category',
    type: 'post' | 'resource' | 'page',
    options: { hideEmpty: false },
  ) => Promise<{ data: { taxonomy: string; slug: string }[] }>;
  discussionBoards: () => Promise<{ data: { slug: string }[] }>;
}
interface Options {
  client: () => SitemapClient;
  origin: () => string;
  now?: () => number;
  reachable?: () => Promise<boolean>;
}
class MissingPage extends Error {}

function escapeXml(value: string): string {
  return value.replace(
    /[<>&'"]/g,
    (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[ch]!,
  );
}

function xml(locs: string[], index = false): string {
  if (locs.length > MAX_ENTRIES) throw new Error('Sitemap entry limit exceeded.');
  const root = index ? 'sitemapindex' : 'urlset';
  const row = index ? 'sitemap' : 'url';
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((loc) => `<${row}><loc>${escapeXml(loc)}</loc></${row}>`).join('')}</${root}>`;
  if (new TextEncoder().encode(body).byteLength > MAX_BYTES)
    throw new Error('Sitemap byte limit exceeded.');
  return body;
}

function response(body: string, status = 200, age = 0): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': status === 200 ? 'public, max-age=300' : 'private, no-store',
      ...(status === 200 ? { Age: String(age) } : {}),
      ...(status === 503 ? { 'Retry-After': '30' } : {}),
    },
  });
}

/**
 * Per-process public XML cache. No cookie, bearer, visitor preference or
 * DTO is retained. A failed build never enters the cache; parallel reads
 * of the same document share the build, with bounded cold concurrency.
 */
export function createSitemapService({
  client,
  origin,
  now = Date.now,
  reachable = async () => true,
}: Options) {
  const cache = new Map<string, { body: string; until: number }>();
  const inflight = new Map<string, Promise<string>>();

  async function document(
    key: string,
    build: (api: SitemapClient, base: string) => Promise<string>,
  ): Promise<Response> {
    try {
      const base = origin();
      if (!(await reachable())) return response(xml([]), 503);
      const cacheKey = base + key;
      const cached = cache.get(cacheKey);
      if (cached && cached.until > now()) {
        cache.delete(cacheKey);
        cache.set(cacheKey, cached);
        return response(
          cached.body,
          200,
          Math.max(0, Math.floor((now() - cached.until + TTL_MS) / 1000)),
        );
      }
      cache.delete(cacheKey);
      let pending = inflight.get(cacheKey);
      if (!pending) {
        if (inflight.size >= MAX_INFLIGHT) return response(xml([]), 503);
        pending = (async () => {
          const body = await build(client(), base);
          cache.set(cacheKey, { body, until: now() + TTL_MS });
          if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
          return body;
        })();
        inflight.set(cacheKey, pending);
        void pending.finally(() => inflight.delete(cacheKey)).catch(() => {});
      }
      return response(await pending);
    } catch (error) {
      return response(xml([]), error instanceof MissingPage ? 404 : 503);
    }
  }

  return {
    index: () =>
      document('/sitemap.xml', async (api, base) => {
        const counts = await Promise.all(KINDS.map((kind) => api[kind]({ page: 1, perPage: 1 })));
        const pages = counts.map((result) =>
          Math.ceil(result.meta.pagination.totalItems / PAGE_SIZE),
        );
        if (pages.reduce((sum, count) => sum + count, 1) > MAX_ENTRIES)
          throw new Error('Sitemap index limit exceeded.');
        const locs = [new URL('/sitemaps/archives.xml', base).href];
        KINDS.forEach((kind, index) => {
          for (let page = 1; page <= pages[index]; page += 1) {
            locs.push(new URL(`/sitemaps/${kind}-${page}.xml`, base).href);
          }
        });
        return xml(locs, true);
      }),
    part: (name: string) => {
      if (name === 'archives')
        return document('/sitemaps/archives.xml', async (api, base) => {
          const [posts, resources, pages, boards] = await Promise.all([
            api.terms('category', 'post', { hideEmpty: false }),
            api.terms('category', 'resource', { hideEmpty: false }),
            api.terms('category', 'page', { hideEmpty: false }),
            api.discussionBoards(),
          ]);
          const paths = new Set(STATIC_PATHS);
          for (const term of [...posts.data, ...resources.data, ...pages.data]) {
            if (term.taxonomy === 'category')
              paths.add(`/categories/${encodeURIComponent(term.slug)}/`);
          }
          for (const board of boards.data)
            paths.add(`/community/board/${encodeURIComponent(board.slug)}/`);
          return xml([...paths].map((path) => new URL(path, base).href));
        });
      const match = /^(posts|resources|pages)-([1-9]\d{0,4})$/.exec(name);
      if (!match || Number(match[2]) > MAX_ENTRIES) return Promise.resolve(response(xml([]), 404));
      const kind = match[1] as Kind;
      const page = Number(match[2]);
      return document('/sitemaps/' + name + '.xml', async (api, base) => {
        const result = await api[kind]({ page, perPage: PAGE_SIZE });
        if (page > result.meta.pagination.totalPages) throw new MissingPage();
        const paths = new Set<string>();
        for (const item of result.data) {
          paths.add(postRoute(item.type, item.slug));
          if (PROFILE_SLUG_PATTERN.test(item.author.slug))
            paths.add(`/profile/${item.author.slug}/`);
        }
        return xml([...paths].map((path) => new URL(path, base).href));
      });
    },
  };
}
