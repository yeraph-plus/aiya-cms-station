import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/pages/api/content/[id]/comments/index';
import { apiVersion } from '@/lib/core/contracts';

const TOKEN = '123.abcdefghijklmnopqrstuvwxyz';
const pagination = {
  page: 2,
  perPage: 1,
  totalItems: 2,
  totalPages: 2,
  hasNext: false,
  hasPrevious: true,
};

async function loadMore(session: boolean) {
  const url = new URL('https://front.example/api/content/42/comments/?page=2&perPage=1');
  return GET({
    request: new Request(url),
    url,
    params: { id: '42' },
    cookies: {
      get: (name: string) => (name === 'aiya_session' && session ? { value: TOKEN } : undefined),
    },
    clientAddress: '127.0.0.1',
  } as unknown as Parameters<typeof GET>[0]);
}

describe('comment pagination proxy', () => {
  beforeEach(() => {
    vi.stubEnv('AIYA_WP_API_URL', 'http://127.0.0.1:9/wp-json/aiya/core/v1/');
    vi.stubEnv('AIYA_ALLOW_LOCAL_HTTP', 'true');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('keeps the session on later pages of restricted content', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      expect(new URL(request.url).pathname).toBe('/wp-json/aiya/core/v1/content/42/comments');
      expect(new URL(request.url).searchParams.get('page')).toBe('2');
      // Emulate the same backend visibility gate as the SSR first page.
      if (request.headers.get('authorization') !== 'Bearer ' + TOKEN) {
        return new Response(
          JSON.stringify({
            error: { code: 'aiya_not_found', message: 'Not found', status: 404 },
            meta: { apiVersion, requestId: 'comments-guest' },
          }),
          { status: 404 },
        );
      }
      return new Response(
        JSON.stringify({
          data: [],
          meta: { apiVersion, requestId: 'comments-member', pagination },
        }),
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const response = await loadMore(true);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, items: [], pagination });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('keeps guest reads anonymous', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(new Request(input, init).headers.get('authorization')).toBeNull();
        return new Response(
          JSON.stringify({
            data: [],
            meta: { apiVersion, requestId: 'comments-public', pagination },
          }),
        );
      }),
    );
    expect((await loadMore(false)).status).toBe(200);
  });
});
