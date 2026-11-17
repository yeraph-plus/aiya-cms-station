import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MediaGallery from '@/components/islands/MediaGallery';

const images = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    url: `/media/test-${i}.jpg`,
    width: 800,
    height: 1200,
    alt: `Photo ${i + 1}`,
  }));
const render = (count: number, concealed = false) =>
  renderToStaticMarkup(
    createElement(MediaGallery, {
      images: images(count),
      locale: 'zh_CN',
      onOpen: () => {},
      concealed,
      revealLabel: '查看敏感图片',
      onReveal: () => {},
    }),
  );

describe('shared community/channel media controls', () => {
  it('omits an empty album and gives a single intrinsic image a named native button', () => {
    expect(render(0)).toBe('');
    const html = render(1);
    expect(html).toContain('<button type="button" aria-label="查看第 1 / 1 张图片"');
    expect(html).toContain('width="800" height="1200"');
    expect(html).toContain('block h-auto w-full');
    expect(html).not.toContain('object-cover');
  });
  it('keeps the three-image lead span on its focusable tile and caps visible tiles at nine', () => {
    expect(render(3)).toMatch(/<button[^>]+class="[^"]*row-span-2/);
    const html = render(12);
    expect(html.match(/<button/g)).toHaveLength(9);
    expect(html).toContain('aria-label="查看第 9 / 12 张图片 · 另有 3 张图片"');
    expect(html).toContain('+3</span>');
  });
  it('makes concealed tiles inaccessible until the sole reveal control is used', () => {
    const html = render(3, true);
    expect(html.match(/disabled="" aria-hidden="true"/g)).toHaveLength(3);
    expect(html.match(/alt=""/g)).toHaveLength(3);
    expect(html).not.toContain('alt="Photo');
    expect(html).toContain('aria-label="查看敏感图片"');
    expect(html.match(/<button type="button"(?! disabled)/g)).toHaveLength(1);
  });
});
