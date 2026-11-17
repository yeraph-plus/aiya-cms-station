import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LoopPager } from '@/components/islands/feed/LoopPager';
import { t } from '@/lib/i18n';

function renderPager(page: number, loading = false) {
  return renderToStaticMarkup(
    createElement(LoopPager, {
      compact: true,
      loading,
      page,
      pagination: {
        page,
        totalPages: 3,
        hasPrevious: page > 1,
        hasNext: page < 3,
      },
      route: { index: '/posts/', pagePattern: '/posts/page/{page}/' },
      query: {},
      copy: t('zh_CN'),
      onGoto: () => {},
    }),
  );
}

describe('compact pagination preserves the control element across states', () => {
  it.each([false, true])('keeps both directions as anchors while loading=%s', (loading) => {
    const html = renderPager(2, loading);
    expect(html.match(/<a\b/g)).toHaveLength(2);
    expect(html).not.toContain('<button');
    expect(html).toContain('href="/posts/"');
    expect(html).toContain('href="/posts/page/3/"');
    expect(html.match(/aria-disabled="true"/g) ?? []).toHaveLength(loading ? 2 : 0);
  });

  it.each([1, 3])('retains a disabled anchor without an invalid target at boundary %s', (page) => {
    const html = renderPager(page);
    const links = html.match(/<a\b[^>]*>/g)!;
    expect(links).toHaveLength(2);
    const boundary = links[page === 1 ? 0 : 1];
    expect(boundary).toContain('aria-disabled="true"');
    expect(boundary).toContain('role="link"');
    expect(boundary).toContain('tabindex="-1"');
    expect(boundary).not.toContain('href=');
  });
});
