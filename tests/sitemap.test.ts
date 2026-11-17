import { describe, expect, it, vi } from 'vitest';
import { createSitemapService, type SitemapClient } from '@/lib/sitemap';

const origin = () => 'https://front.example';
const item = (slug = 'hello', author = 'writer') => ({
  slug,
  type: 'post',
  author: { slug: author },
});
const page = (totalItems = 5001, data = [item()]) => ({
  data,
  meta: { pagination: { totalItems, totalPages: Math.ceil(totalItems / 100) } },
});
function fixture() {
  const api = {
    posts: vi.fn<SitemapClient['posts']>().mockResolvedValue(page()),
    resources: vi.fn<SitemapClient['resources']>().mockResolvedValue(page(0, [])),
    pages: vi.fn<SitemapClient['pages']>().mockResolvedValue(page(0, [])),
    terms: vi.fn<SitemapClient['terms']>().mockResolvedValue({ data: [] }),
    discussionBoards: vi.fn<SitemapClient['discussionBoards']>().mockResolvedValue({ data: [] }),
  };
  return { api, service: createSitemapService({ client: () => api, origin }) };
}

describe('bounded sitemap reads', () => {
  it('indexes content beyond 5000 with three count reads and no full walk', async () => {
    const { api, service } = fixture();
    const response = await service.index();
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('<sitemapindex');
    expect(body).toContain('/sitemaps/posts-51.xml');
    expect(body).not.toContain('/sitemaps/posts-52.xml');
    expect(body).toContain('/sitemaps/archives.xml');
    expect(body).not.toContain('/sitemaps/resources-1.xml');
    for (const kind of ['posts', 'resources', 'pages'] as const) {
      expect(api[kind]).toHaveBeenCalledExactlyOnceWith({ page: 1, perPage: 1 });
    }
    expect(api.terms).not.toHaveBeenCalled();
    expect(api.discussionBoards).not.toHaveBeenCalled();
  });

  it('reads only the requested content window, dedupes authors and escapes XML', async () => {
    const { api, service } = fixture();
    api.posts.mockResolvedValue(
      page(5001, [item('one&two'), item('two'), item('legacy', 'old_name')]),
    );
    const response = await service.part('posts-51');
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('/posts/one&amp;two/');
    expect(body.match(/\/profile\/writer\//g)).toHaveLength(1);
    expect(body).not.toContain('/profile/old_name/');
    expect(api.posts).toHaveBeenCalledExactlyOnceWith({ page: 51, perPage: 100 });
    expect(api.resources).not.toHaveBeenCalled();
    expect(api.pages).not.toHaveBeenCalled();
  });

  it('unions all category vocabularies and boards without human filters', async () => {
    const { api, service } = fixture();
    api.terms.mockImplementation(async (_taxonomy, type) => ({
      data: [
        { taxonomy: 'category', slug: 'shared' },
        { taxonomy: 'category', slug: type },
        { taxonomy: 'tag', slug: 'thin' },
      ],
    }));
    api.discussionBoards.mockResolvedValue({ data: [{ slug: 'help' }] });
    const body = await (await service.part('archives')).text();
    expect(body).toContain('<loc>https://front.example/</loc>');
    expect(body.match(/\/categories\/shared\//g)).toHaveLength(1);
    for (const type of ['post', 'resource', 'page'] as const) {
      expect(body).toContain('/categories/' + type + '/');
      expect(api.terms).toHaveBeenCalledWith('category', type, { hideEmpty: false });
    }
    expect(body).toContain('/community/board/help/');
    expect(body).not.toContain('/thin/');
    expect(api.posts).not.toHaveBeenCalled();
  });

  it.each(['posts-0', 'posts-01', 'posts-50001', 'posts-9999999999999', 'users-1', '../posts-1'])(
    'rejects %s before querying',
    async (name) => {
      const { api, service } = fixture();
      expect((await service.part(name)).status).toBe(404);
      expect(api.posts).not.toHaveBeenCalled();
    },
  );

  it('returns uncached 404 for a removed last page', async () => {
    const { api, service } = fixture();
    api.posts.mockResolvedValueOnce(page(1, []));
    const missing = await service.part('posts-2');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toContain('no-store');
    expect((await service.part('posts-2')).status).toBe(200);
    expect(api.posts).toHaveBeenCalledTimes(2);
  });

  it('fails closed instead of silently truncating an over-limit index', async () => {
    const { api, service } = fixture();
    api.posts.mockResolvedValue(page(5_000_000));
    const response = await service.index();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('<loc>');
    expect(response.headers.get('Retry-After')).toBe('30');
  });

  it('never caches a partial archive after any upstream failure', async () => {
    const { api, service } = fixture();
    api.discussionBoards.mockRejectedValueOnce(new Error('offline'));
    const failed = await service.part('archives');
    expect(failed.status).toBe(503);
    expect(failed.headers.get('Cache-Control')).toContain('no-store');
    expect(await failed.text()).not.toContain('<loc>');
    expect((await service.part('archives')).status).toBe(200);
    expect(api.discussionBoards).toHaveBeenCalledTimes(2);
  });
});

describe('sitemap process cache', () => {
  it('honors backend reachability even while successful XML is still cached', async () => {
    const { api } = fixture();
    const reachable = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
    const service = createSitemapService({ client: () => api, origin, reachable });
    expect((await service.index()).status).toBe(200);
    const failed = await service.index();
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain('<loc>');
    expect(api.posts).toHaveBeenCalledTimes(1);
  });
  it('shares concurrent work, caches successful XML, and expires without serving stale success', async () => {
    const { api } = fixture();
    let at = 0;
    const service = createSitemapService({ client: () => api, origin, now: () => at });
    await Promise.all(Array.from({ length: 10 }, () => service.index()));
    expect(api.posts).toHaveBeenCalledTimes(1);
    at = 100_000;
    const cached = await service.index();
    expect(cached.status).toBe(200);
    expect(cached.headers.get('Age')).toBe('100');
    expect(api.posts).toHaveBeenCalledTimes(1);
    at = 300_001;
    api.posts.mockRejectedValueOnce(new Error('offline'));
    expect((await service.index()).status).toBe(503);
    expect((await service.index()).status).toBe(200);
    expect(api.posts).toHaveBeenCalledTimes(3);
  });

  it('bounds the cache and evicts the least recently read XML', async () => {
    const { api } = fixture();
    api.posts.mockResolvedValue(page(10_000));
    const service = createSitemapService({ client: () => api, origin });
    for (let page = 1; page <= 64; page += 1) await service.part('posts-' + page);
    await service.part('posts-1');
    await service.part('posts-65');
    await service.part('posts-1');
    expect(api.posts).toHaveBeenCalledTimes(65);
    await service.part('posts-2');
    expect(api.posts).toHaveBeenCalledTimes(66);
  });

  it('limits distinct concurrent cold loads while still merging identical requests', async () => {
    const { api } = fixture();
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.posts.mockImplementation(async () => {
      await waiting;
      return page();
    });
    const service = createSitemapService({ client: () => api, origin });
    const requests = Array.from({ length: 8 }, (_, i) => service.part('posts-' + (i + 1)));
    const same = service.part('posts-1');
    expect((await service.part('posts-9')).status).toBe(503);
    release();
    expect(
      (await Promise.all([...requests, same])).every((response) => response.status === 200),
    ).toBe(true);
    expect(api.posts).toHaveBeenCalledTimes(8);
  });
});
