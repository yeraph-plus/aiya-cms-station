import { describe, expect, it } from 'vitest';

import {
  channelGroupTexts,
  estimateChannelCardHeight,
  groupChannelRows,
  mediaGridClass,
  mediaGridLayout,
  mergeChannelOptions,
  packColumns,
  resolveChannelBlocks,
  type ChannelGroup,
  type ChannelPost,
  type ChannelTextEntity,
} from '@/lib/channels';

function row(overrides: Partial<ChannelPost>): ChannelPost {
  return {
    id: 1,
    kind: 'text',
    text: '',
    entities: [],
    media: [],
    channel: { id: -1001234567890, title: 'Example', username: 'example', nsfw: false },
    tgLink: 'https://t.me/example/1',
    mediaGroupId: null,
    postedAt: '2026-10-07T00:00:00+00:00',
    ...overrides,
  };
}

function entity(overrides: Partial<ChannelTextEntity>): ChannelTextEntity {
  return { type: 'bold', offset: 0, length: 1, url: null, ...overrides };
}

function groupOf(post: ChannelPost): ChannelGroup {
  return { groupId: null, rows: [post] };
}

describe('channel picker recovery', () => {
  it('retains discovered sources through an empty or single-source search', () => {
    const source = (id: number, title: string) =>
      groupOf(row({ channel: { id, title, username: null, nsfw: false } }));
    const catalog = mergeChannelOptions([], [source(1, 'First'), source(2, 'Second')]);
    expect(mergeChannelOptions(catalog, [])).toEqual(catalog);
    expect(mergeChannelOptions(catalog, [source(2, 'Second')])).toEqual(catalog);
    expect(
      mergeChannelOptions(catalog, [source(2, 'Renamed'), source(3, 'Third'), source(4, '')]),
    ).toEqual([
      { id: 1, title: 'First' },
      { id: 2, title: 'Renamed' },
      { id: 3, title: 'Third' },
    ]);
    expect(catalog).toEqual([
      { id: 1, title: 'First' },
      { id: 2, title: 'Second' },
    ]);
  });
});

function leafText(blocks: ReturnType<typeof resolveChannelBlocks>): string {
  return blocks.map((block) => block.leaves.map((leaf) => leaf.text).join('')).join('');
}

describe('groupChannelRows', () => {
  it('merges only CONSECUTIVE rows sharing mediaGroupId', () => {
    const groups = groupChannelRows([
      row({ id: 4, mediaGroupId: 'a' }),
      row({ id: 3, mediaGroupId: 'a' }),
      row({ id: 2, text: 'interrupting text post', mediaGroupId: null }),
      row({ id: 1, mediaGroupId: 'a' }),
    ]);
    expect(groups.map((group) => group.rows.map((row) => row.id))).toEqual([[4, 3], [2], [1]]);
    expect(groups.every((group) => group.groupId !== null || group.rows.length === 1)).toBe(true);
  });

  it('keeps null-group and singleton rows one per group, order preserved', () => {
    const groups = groupChannelRows([
      row({ id: 2, mediaGroupId: null }),
      row({ id: 1, mediaGroupId: 'x' }),
    ]);
    expect(groups.map((group) => group.groupId)).toEqual([null, 'x']);
    expect(groups.map((group) => group.rows.length)).toEqual([1, 1]);
  });
});

describe('mediaGridLayout', () => {
  it('matches the album grid recipes cell-for-cell (render and estimator share it)', () => {
    expect(mediaGridLayout(1)).toEqual({ cols: 1, rows: 1, leadSpan: false, shown: 1 });
    expect(mediaGridLayout(2)).toEqual({ cols: 2, rows: 1, leadSpan: false, shown: 2 });
    expect(mediaGridLayout(3)).toEqual({ cols: 2, rows: 2, leadSpan: true, shown: 3 });
    expect(mediaGridLayout(4)).toEqual({ cols: 2, rows: 2, leadSpan: false, shown: 4 });
    expect(mediaGridLayout(5)).toEqual({ cols: 3, rows: 2, leadSpan: false, shown: 5 });
    expect(mediaGridLayout(6)).toEqual({ cols: 3, rows: 2, leadSpan: false, shown: 6 });
    expect(mediaGridLayout(7)).toEqual({ cols: 3, rows: 3, leadSpan: false, shown: 7 });
    expect(mediaGridLayout(9)).toEqual({ cols: 3, rows: 3, leadSpan: false, shown: 9 });
  });

  it('caps the board at nine tiles and reports the overflow tail', () => {
    expect(mediaGridLayout(10)).toEqual({ cols: 3, rows: 3, leadSpan: false, shown: 9 });
    expect(mediaGridLayout(40)).toEqual({ cols: 3, rows: 3, leadSpan: false, shown: 9 });
    expect(mediaGridLayout(0)).toEqual({ cols: 1, rows: 1, leadSpan: false, shown: 1 });
  });

  it('column classes ride the shared map (no island keeps its own copy)', () => {
    expect(mediaGridClass(1)).toBe('grid-cols-1');
    expect(mediaGridClass(2)).toBe('grid-cols-2 grid-rows-1 aspect-2/1');
    expect(mediaGridClass(3)).toBe('grid-cols-2 grid-rows-2 aspect-square');
    expect(mediaGridClass(4)).toBe('grid-cols-2 grid-rows-2 aspect-square');
    expect(mediaGridClass(6)).toBe('grid-cols-3 grid-rows-2 aspect-3/2');
    expect(mediaGridClass(9)).toBe('grid-cols-3 grid-rows-3 aspect-square');
  });
});

describe('estimateChannelCardHeight', () => {
  const mediaRow = (count: number): ChannelPost =>
    row({
      text: '',
      media: Array.from({ length: count }, (_, index) => ({
        url: `https://aiya.test/${index}.jpg`,
        width: 800,
        height: 800,
      })),
    });

  it('a text-only card grows with line wraps, CJK wraps sooner than latin', () => {
    const base = estimateChannelCardHeight(groupOf(row({ text: '' })), 3);
    expect(estimateChannelCardHeight(groupOf(row({ text: '一'.repeat(40) })), 3)).toBeGreaterThan(
      base,
    );
    expect(estimateChannelCardHeight(groupOf(row({ text: '一'.repeat(200) })), 3)).toBeGreaterThan(
      estimateChannelCardHeight(groupOf(row({ text: '一'.repeat(40) })), 3),
    );
    // 40 full-width glyphs fill more of the 3-column measure than 40 narrow ones.
    expect(estimateChannelCardHeight(groupOf(row({ text: 'a'.repeat(40) })), 3)).toBeLessThan(
      estimateChannelCardHeight(groupOf(row({ text: '一'.repeat(40) })), 3),
    );
  });

  it('media adds contract-derived height: a capped nine-tile board rides three rows', () => {
    const base = estimateChannelCardHeight(groupOf(row({ text: '' })), 3);
    expect(estimateChannelCardHeight(groupOf(mediaRow(1)), 3)).toBeGreaterThan(base);
    expect(estimateChannelCardHeight(groupOf(mediaRow(10)), 3)).toBeGreaterThan(
      estimateChannelCardHeight(groupOf(mediaRow(2)), 3),
    );
  });

  it('a single image is estimated at its own ratio, not a fixed slot', () => {
    const tall = groupOf(
      row({
        text: '',
        media: [{ url: 'https://aiya.test/tall.png', width: 800, height: 2400 }],
      }),
    );
    const wide = groupOf(
      row({
        text: '',
        media: [{ url: 'https://aiya.test/wide.png', width: 2400, height: 800 }],
      }),
    );
    expect(estimateChannelCardHeight(tall, 3)).toBeGreaterThan(estimateChannelCardHeight(wide, 3));
  });

  it('measures every album row, not just the first (a late caption still counts)', () => {
    const album = (rows: ChannelPost[]): ChannelGroup => ({ groupId: 'album', rows });
    const tile = { url: 'https://aiya.test/tile.png', width: 800, height: 800 };
    const bare = album([
      row({ id: 2, text: '', media: [tile] }),
      row({ id: 1, text: '', media: [tile] }),
    ]);
    const captioned = album([
      row({ id: 2, text: '', media: [tile] }),
      row({ id: 1, text: '一'.repeat(40), media: [tile] }),
    ]);
    expect(estimateChannelCardHeight(captioned, 3)).toBeGreaterThan(
      estimateChannelCardHeight(bare, 3),
    );
    // Two rows of text stack taller than one row carrying the same glyphs.
    const split = album([
      row({ id: 2, text: '一'.repeat(40) }),
      row({ id: 1, text: '一'.repeat(40) }),
    ]);
    expect(estimateChannelCardHeight(split, 3)).toBeGreaterThan(
      estimateChannelCardHeight(groupOf(row({ text: '一'.repeat(80) })), 3),
    );
  });
});

describe('channelGroupTexts', () => {
  it('keeps every row that carries text, in row order', () => {
    const group: ChannelGroup = {
      groupId: 'album',
      rows: [row({ id: 2, text: '' }), row({ id: 1, text: 'late caption' })],
    };
    expect(channelGroupTexts(group).map((post) => post.text)).toEqual(['late caption']);
    expect(channelGroupTexts(groupOf(row({ text: '' })))).toEqual([]);
  });
});

describe('packColumns', () => {
  it('greedily places each card on the currently shortest column', () => {
    expect(packColumns([5, 1, 1, 1], 2)).toEqual([0, 1, 1, 1]);
  });

  it('ties resolve to the lowest column index (deterministic)', () => {
    expect(packColumns([1, 1, 1], 3)).toEqual([0, 1, 2]);
  });

  it('re-packing a grown feed is prefix-stable: a placed card never moves', () => {
    const heights = [3, 1, 4, 1, 5, 9, 2, 6];
    const before = packColumns(heights.slice(0, 4), 3);
    const after = packColumns(heights, 3);
    before.forEach((column, index) => expect(after[index]).toBe(column));
  });

  it('degenerate count packs everything into one column', () => {
    expect(packColumns([1, 2, 3], 0)).toEqual([0, 0, 0]);
  });
});

describe('resolveChannelBlocks', () => {
  it('a row without entities renders as one plain paragraph (plain-text fallback)', () => {
    const blocks = resolveChannelBlocks('plain text', []);
    expect(blocks).toEqual([
      { block: 'p', leaves: [{ text: 'plain text', styles: [], href: null }] },
    ]);
  });

  it('splits plain → styled → plain around an inline span', () => {
    const blocks = resolveChannelBlocks('ab cd', [entity({ type: 'bold', offset: 3, length: 2 })]);
    expect(blocks[0]!.leaves.map((leaf) => [leaf.text, leaf.styles])).toEqual([
      ['ab ', []],
      ['cd', ['bold']],
    ]);
  });

  it('nests a link inside bold: style chain composes, the link wins href', () => {
    const blocks = resolveChannelBlocks('abcd', [
      entity({ type: 'bold', offset: 0, length: 4 }),
      entity({ type: 'link', offset: 1, length: 2, url: 'https://x.example/' }),
    ]);
    expect(blocks[0]!.leaves).toEqual([
      { text: 'a', styles: ['bold'], href: null },
      { text: 'bc', styles: ['bold', 'link'], href: 'https://x.example/' },
      { text: 'd', styles: ['bold'], href: null },
    ]);
  });

  it('renders partial overlaps as stacked covering sets instead of dropping them', () => {
    const text = 'abcdef';
    const blocks = resolveChannelBlocks(text, [
      entity({ type: 'bold', offset: 1, length: 4 }), // 1–5
      entity({ type: 'italic', offset: 2, length: 5 }), // 2–7, clamped to 2–6
      entity({ type: 'bold', offset: 4, length: 99 }), // 4–6, clamped to the end
      entity({ type: 'italic', offset: 99, length: 5 }), // empty after clamp → dropped
    ]);
    expect(leafText(blocks)).toBe(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.leaves.map((leaf) => leaf.styles)).toEqual([
      [],
      ['bold'],
      ['bold', 'italic'],
      ['bold', 'italic'],
      ['italic', 'bold'],
    ]);
  });

  it('a mention span links into the site search with its raw text', () => {
    const blocks = resolveChannelBlocks('hi @aiya_cms!', [
      entity({ type: 'mention', offset: 3, length: 9 }),
    ]);
    expect(blocks[0]!.leaves).toEqual([
      { text: 'hi ', styles: [], href: null },
      { text: '@aiya_cms', styles: ['mention'], href: '/search/%40aiya_cms/' },
      { text: '!', styles: [], href: null },
    ]);
  });

  it('a hashtag span stays a linkless styled decoration (the island fills the search box on click)', () => {
    const blocks = resolveChannelBlocks('tag #aiya end', [
      entity({ type: 'hashtag', offset: 4, length: 5 }),
    ]);
    expect(blocks[0]!.leaves[1]).toEqual({
      text: '#aiya',
      styles: ['hashtag'],
      href: null,
    });
  });

  it('a bare url span links to itself, http(s) only', () => {
    const blocks = resolveChannelBlocks('see https://y.example/ end', [
      entity({ type: 'url', offset: 4, length: 18 }),
    ]);
    const leaf = blocks[0]!.leaves.find((leaf) => leaf.href !== null)!;
    expect(leaf.href).toBe('https://y.example/');
    expect(leaf.styles).toContain('url');
  });

  it('a protocol-less url span gets https:// prepended', () => {
    const blocks = resolveChannelBlocks('see example.com/x end', [
      entity({ type: 'url', offset: 4, length: 13 }),
    ]);
    const leaf = blocks[0]!.leaves.find((leaf) => leaf.href !== null)!;
    expect(leaf.href).toBe('https://example.com/x');
  });

  it('an explicit link outranks a covering url span for the shared segment', () => {
    const blocks = resolveChannelBlocks('abcdefghij', [
      entity({ type: 'url', offset: 0, length: 10 }),
      entity({ type: 'link', offset: 2, length: 2, url: 'https://x.example/' }),
    ]);
    expect(blocks[0]!.leaves.map((leaf) => leaf.href)).toEqual([
      'https://abcdefghij/',
      'https://x.example/',
      'https://abcdefghij/',
    ]);
  });

  it('pre and blockquote entities open blocks of their own kind', () => {
    const blocks = resolveChannelBlocks('before code after', [
      entity({ type: 'pre', offset: 7, length: 4 }),
    ]);
    expect(blocks.map((block) => block.block)).toEqual(['p', 'pre', 'p']);
    expect(leafText(blocks)).toBe('before code after');
  });

  it('adjacent blockquote segments merge into one quote block', () => {
    const blocks = resolveChannelBlocks('abcdef', [
      entity({ type: 'blockquote', offset: 0, length: 3 }),
      entity({ type: 'blockquote', offset: 3, length: 3 }),
    ]);
    expect(blocks).toEqual([
      {
        block: 'blockquote',
        leaves: [
          { text: 'abc', styles: [], href: null },
          { text: 'def', styles: [], href: null },
        ],
      },
    ]);
  });

  it('the joined leaf text always equals the source text (content invariant)', () => {
    const text = 'The quick brown fox jumps';
    const blocks = resolveChannelBlocks(text, [
      entity({ type: 'spoiler', offset: 4, length: 5 }),
      entity({ type: 'code', offset: 10, length: 5 }),
      entity({ type: 'link', offset: 16, length: 5, url: 'https://z.example/' }),
    ]);
    expect(leafText(blocks)).toBe(text);
  });
});
