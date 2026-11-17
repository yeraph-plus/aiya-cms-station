import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import RatingRow from '@/components/islands/RatingRow';
import { t } from '@/lib/i18n';

const copy = t('zh_CN').posts;
const render = (initialRating: number | null, initialScore: number | null = 7.4) =>
  renderToString(
    createElement(RatingRow, {
      postId: 42,
      initialRating,
      initialScore,
      initialCount: 5,
      locale: 'zh_CN',
      labels: { rating: copy.rating, countText: copy.ratingCount, thanks: copy.ratingThanks },
    }),
  );

describe('rating semantics on first render', () => {
  it('has five named native options and keeps the average out of the unselected control', () => {
    const html = render(null);
    expect(html.match(/type="radio"/g)).toHaveLength(5);
    for (const value of [2, 4, 6, 8, 10]) {
      expect(html).toContain(`value="${value}"`);
      expect(html).toContain(copy.ratingOption(value));
    }
    expect(html).not.toContain('checked=""');
    expect(html).not.toContain('role="slider"');
    expect(html).toContain(copy.ratingUnrated);
    expect(html).toContain(copy.ratingAverage(7.4));
    expect(html).toMatch(/<button[^>]*disabled=""/);
  });

  it('retains a readable checked personal vote distinct from the average after refresh', () => {
    const html = render(8);
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="8"/);
    expect(html).toContain(copy.ratingOwn(8));
    expect(html).toContain(copy.ratingAverage(7.4));
    expect(html).not.toContain('<button');
  });

  it('uses an empty aggregate label without inventing a personal vote', () => {
    const html = render(null, null);
    expect(html).toContain(copy.ratingAverage(null));
    expect(html).not.toContain('checked=""');
  });
});
