import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import UserCenter from '@/components/islands/UserCenter';
import PostLoop, { type LoopChip } from '@/components/islands/feed/PostLoop';
import { ChannelCard } from '@/components/islands/channels/ChannelFeed';
import { ArticleBody } from '@/components/islands/detail/parts';
import { SimpleHeader } from '@/components/islands/detail/ArticleHeader';
import CommentSection from '@/components/islands/CommentSection';
import CommunityFeed from '@/components/islands/user-center/CommunityFeed';
import type { FeedThread } from '@/lib/community';
import type { SiteComments } from '@/lib/core/contracts';
import type { PostDetail, PostSummary } from '@/lib/core/contracts';
import type { UserCenterCopy, UserCenterUser } from '@/components/islands/user-center/types';
import { groupChannelRows, type ChannelPost } from '@/lib/channels';
import { t } from '@/lib/i18n';

/**
 * Island SSR guard (2026-09-28 事故后的常驻执法): every island is rendered on
 * the server before it ever hydrates, so whatever the *render path* touches
 * must exist there. A `document.cookie` read inside a useState lazy
 * initializer looked harmless — the initializer runs under SSR too — and it
 * threw `document is not defined` mid-stream: the signed-in shell was cut
 * off right after the notification bell, so no page below the header and no
 * island script reached the browser ("all islands dead", live outage).
 *
 * Two rules follow. The session islands must actually render on the server
 * (nothing catches this today: no route renders a signed-in shell in CI),
 * and browser globals stay out of the render path — effects and event
 * handlers only. Reading visitor state during render is the shell's job; it
 * arrives as a prop (e.g. user.softNsfw from lib/nsfw.ts).
 */

const copy = t('zh_CN');
const shell = copy.shell;

function copyFixture(): UserCenterCopy {
  return {
    login: shell.login,
    register: shell.register,
    logout: shell.logout,
    profile: shell.profile,
    favorites: shell.favorites,
    followingTitle: copy.profile.followingTitle,
    wallet: copy.membership.walletLedgerLink,
    membership: copy.membership.sponsorTitle,
    accountSettings: copy.profile.accountSettings,
    chatSupport: shell.chatSupport,
    emailLabel: shell.emailLabel,
    passwordLabel: shell.passwordLabel,
    passwordConfirmLabel: shell.passwordConfirmLabel,
    nicknameLabel: shell.nicknameLabel,
    localeLabel: shell.localeLabel,
    authFailed: shell.authFailed,
    loginSuccess: shell.loginSuccess,
    registerSuccess: shell.registerSuccess,
    logoutSuccess: shell.logoutSuccess,
    forgotPassword: shell.forgotPassword,
    welcome: shell.welcome('SSR Probe'),
    remember: shell.remember,
    switchToRegisterHint: shell.switchToRegisterHint,
    switchToLoginHint: shell.switchToLoginHint,
    notifications: shell.notifications,
    notificationsList: shell.notificationsList,
    notificationsLoading: shell.notificationsLoading,
    notificationsEmpty: shell.notificationsEmpty,
    notificationsError: shell.notificationsError,
    showNsfw: shell.showNsfw,
    showNsfwLocked: shell.showNsfwLocked,
    notificationsViewAll: shell.notificationsViewAll,
    notificationsLoadMore: shell.notificationsLoadMore,
  };
}

function sessionUser(showNsfw: boolean, softNsfw: boolean): UserCenterUser {
  return {
    nickname: 'SSR Probe',
    avatarUrl: null,
    roleLabel: shell.roleLabels.sponsor,
    slug: 'ssr-probe',
    email: 'ssr-probe@example.com',
    showNsfw,
    softNsfw,
    membershipTierName: null,
  };
}

const locale = 'zh_CN' as const;

function renderUserCenter(
  user: UserCenterUser | null,
  variant: 'desktop' | 'mobile' = 'desktop',
): string {
  return renderToString(
    createElement(UserCenter, {
      user,
      registrationOpen: true,
      localeTag: 'zh-CN',
      locale,
      timezone: 'Asia/Shanghai',
      copy: copyFixture(),
      variant,
    }),
  );
}

describe('shell islands render on the server', () => {
  it('renders the signed-out entries for an anonymous visitor', () => {
    const html = renderUserCenter(null);
    expect(html).toContain(shell.login);
    expect(html).toContain(shell.register);
  });

  it('renders the signed-in menu across every switch combination', () => {
    // [hard switch (account meta), soft switch (cookie prop)]: the hard one
    // short-circuits the OR that used to read the cookie in render.
    for (const [hard, soft] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ] as const) {
      expect(renderUserCenter(sessionUser(hard, soft))).toContain('SSR Probe');
    }
  });

  it('labels a non-member header button with the join CTA', () => {
    expect(renderUserCenter(sessionUser(false, false))).toContain(copy.membership.joinMembership);
  });

  it('renders the membership tier badge from the shell prop', () => {
    const html = renderUserCenter({ ...sessionUser(false, false), membershipTierName: '进阶方案' });
    expect(html).toContain('进阶方案');
  });

  it('renders the mobile credits chip with the full avatar menu', () => {
    const html = renderUserCenter(sessionUser(false, false), 'mobile');
    expect(html).toContain(copy.membership.walletOpen);
    expect(html).toContain('SSR Probe');
    // The membership header button stays desktop-only; mobile reaches the
    // modal through the dropdown's 会员 item.
    expect(html).not.toContain(copy.membership.joinMembership);
  });
});

/** The channel card is the album renderer: a caption that rides a later
    album row must still reach the server HTML (rows[0] alone dropped it). */
function channelPost(overrides: Partial<ChannelPost>): ChannelPost {
  return {
    id: 1,
    kind: 'photo',
    text: '',
    entities: [],
    media: [{ url: 'https://aiya.test/album.png', width: 800, height: 600 }],
    channel: { id: -1001234567890, title: 'Example', username: 'example', nsfw: false },
    tgLink: 'https://t.me/example/1',
    mediaGroupId: 'album',
    postedAt: '2026-10-13T00:00:00+00:00',
    ...overrides,
  };
}

describe('channel cards render on the server', () => {
  it('renders the caption of a later album row, not just the first row', () => {
    const group = groupChannelRows([
      channelPost({ id: 2 }),
      channelPost({ id: 1, text: '相册说明文字' }),
    ])[0]!;
    const html = renderToString(
      createElement(ChannelCard, {
        group,
        locale,
        timezone: 'Asia/Shanghai',
        showNsfw: false,
        onOpen: () => {},
        onTag: () => {},
      }),
    );
    expect(html).toContain('相册说明文字');
    expect(html).toContain('https://aiya.test/album.png');
    // The card stacks text above the media area: DOM order is visual order.
    expect(html.indexOf('相册说明文字')).toBeLessThan(html.indexOf('https://aiya.test/album.png'));
    expect(html).toContain('aria-label="查看第 1 / 2 张图片"');
  });
});

describe('community cards render on the server', () => {
  it('nests thread headings below the list and identifies each reply toggle and media control', () => {
    const thread: FeedThread = {
      id: 42,
      title: '社区标题',
      board: null,
      status: 'open',
      author: { id: 1, name: 'Reader', slug: 'reader', avatar: null },
      replies: 2,
      tags: [],
      images: [{ url: '/media/thread.jpg', width: 800, height: 600, alt: '内容图' }],
      lastReplyAt: '',
      publishedAt: '2026-11-17T00:00:00Z',
      canEdit: false,
      canDelete: false,
      canReply: false,
      contentSafe: '<p>社区正文</p>',
      likes: 0,
      viewerLiked: false,
    };
    const html = renderToString(
      createElement(CommunityFeed, {
        initialThreads: [thread],
        initialPagination: {
          page: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        },
        boards: [],
        initialBoard: '',
        canPost: false,
        user: null,
        locale,
      }),
    );
    expect(html).toMatch(/<h3[^>]*>社区标题<\/h3>/);
    expect(html).toContain('aria-label="回复 2 · 社区标题"');
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="[^"]+-42-replies"/);
    expect(html).toContain('aria-label="查看第 1 / 1 张图片"');
    expect(html).toContain('<time dateTime="2026-11-17T00:00:00Z">');
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('已经到底了</span></div><div aria-hidden="true"></div>');
  });
});

/**
 * The category table never fits one toolbar row: PostLoop keeps the busiest
 * window in the row and hands the tail to the panel's category row (split at
 * lib/filters' CATEGORY_CHIP_CAP). The panel is closed at first paint, so the
 * tail must not reach the SSR HTML at all — and the chevron appears exactly
 * when there is a tail to reach.
 */
function loopChips(count: number): LoopChip[] {
  return [
    { slug: '', name: '全部', href: '/posts/' },
    ...Array.from({ length: count }, (_, index) => ({
      slug: `term-${index + 1}`,
      name: `分类 ${index + 1}`,
      // Descending counts: the ranking mirrors the fixture order, so where the
      // cut lands is unambiguous.
      count: 1000 - index,
      href: `/posts/?category=term-${index + 1}`,
    })),
  ];
}

/** The bare minimum a FeedCard reads: the tests below need a non-empty list
    so the append sentinel (and the pager) have something to speak about. */
function loopItem(id: number, overrides: Partial<PostSummary> = {}): PostSummary {
  return {
    id,
    type: 'post',
    slug: `probe-${id}`,
    title: `Probe ${id}`,
    excerpt: '',
    badges: [],
    categories: [],
    author: { name: '', avatar: null },
    metrics: { views: 0, likes: 0, comments: 0, ratingScore: null, ratingCount: null },
    thumbnail: null,
    ...overrides,
  } as unknown as PostSummary;
}

function renderLoop(
  chips: LoopChip[],
  options: {
    heading?: string;
    hasNext?: boolean;
    item?: Partial<PostSummary>;
    view?: 'grid' | 'list';
    query?: Record<string, string>;
    more?: { href: string; label: string };
    tags?: boolean;
  } = {},
): string {
  return renderToString(
    createElement(PostLoop, {
      endpoint: '/api/feed/posts/',
      items: [loopItem(1, options.item)],
      defaultView: options.view,
      pagination: { page: 1, totalPages: 3, hasNext: options.hasNext ?? true, hasPrevious: false },
      page: 1,
      query: options.query ?? {},
      route: { index: '/posts/', pagePattern: '/posts/page/{page}/', carry: ['category'] },
      chips,
      categoryLabel: '分类',
      heading: options.heading,
      more: options.more,
      tagGroups: options.tags
        ? [{ key: 'tag', label: '标签', items: [{ slug: 'known', name: '已知标签' }] }]
        : undefined,
      emptyText: copy.posts.listEmpty,
      errorText: copy.state.backendMessage,
      locale,
    }),
  );
}

describe('the loop category window renders on the server', () => {
  it('keeps the tail out of the toolbar row and behind the chevron', () => {
    const html = renderLoop(loopChips(15));
    expect(html).toContain('分类 12');
    // Neither chip nor crawlable href for the three quietest terms.
    expect(html).not.toContain('分类 13');
    expect(html).not.toContain('term-13');
    // The tail is what justifies the filter chevron on a chips-only list.
    expect(html).toContain(copy.posts.filter);
  });

  it('drops the chevron when the whole table fits the row', () => {
    const html = renderLoop(loopChips(12));
    expect(html).toContain('分类 12');
    expect(html).not.toContain(copy.posts.filter);
  });
});

describe('closed filters retain named conditions', () => {
  it('shows removable tags and non-default sort without opening the panel', () => {
    const html = renderLoop(loopChips(15), {
      query: { category: 'term-15', tag: 'known,missing', sort: 'oldest' },
      tags: true,
    });
    expect(html).toContain('aria-expanded="false"');
    for (const name of ['分类 分类 15', '已知标签', 'missing', copy.posts.sortOldest]) {
      expect(html).toContain(`aria-label="${copy.posts.clearFilter}: ${name}"`);
    }
    expect(html).toContain(copy.posts.clearTags);
    // These are collapsed-panel-only choices, not duplicate sort controls.
    expect(html).not.toContain('aria-pressed="false">最早在前');
  });

  it('escapes unknown tag names and avoids a clear-all action for one tag', () => {
    const html = renderLoop([], { query: { tag: '<probe>' } });
    expect(html).toContain('&lt;probe&gt;');
    expect(html).not.toContain('<probe>');
    expect(html).not.toContain(copy.posts.clearTags);
  });

  it('leaves default sorting and toolbar categories in their existing controls', () => {
    const html = renderLoop(loopChips(15), { query: { category: 'term-1', sort: 'newest' } });
    expect(html).not.toContain(`aria-label="${copy.posts.clearFilter}:`);
  });
});

describe('summary sections identify their own content and navigation', () => {
  it('nests card headings and names both archive and pager by section', () => {
    const html = renderLoop([], {
      heading: '区块一',
      more: { href: '/posts/', label: copy.home.viewAll },
    });
    expect(html).toMatch(/<h2[^>]*>[\s\S]*?区块一[\s\S]*?<\/h2>/);
    expect(html).toMatch(/<h3[^>]*>[\s\S]*?Probe 1[\s\S]*?<\/h3>/);
    expect(html).toContain(`aria-label="区块一 · ${copy.home.viewAll}"`);
    expect(html).toContain(`aria-label="区块一 · ${copy.common.pagination}"`);
    expect(html).toContain(
      `aria-label="区块一 · ${copy.common.pagination} · ${copy.common.nextPage}"`,
    );
    const pager = /<nav[^>]*aria-label="区块一 · 分页"[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0];
    expect(pager).toBeDefined();
    expect(pager?.match(/<li\b/g)).toHaveLength(2);
    expect(pager).not.toContain('aria-current="page"');
    expect(html.indexOf(pager!)).toBeLessThan(html.indexOf('<h3'));
    expect(html).toMatch(
      /<h2[^>]*><a[^>]*href="\/posts\/"[^>]*aria-label="区块一 · 查看全部"[^>]*>区块一<\/a><\/h2>/,
    );
    expect(html).not.toContain(`>${copy.home.viewAll}`);
    expect(html).toContain('min-h-12 pb-4');
    expect(html).toContain('after:h-1 after:bg-primary');
    expect(renderLoop(loopChips(1))).not.toContain('<h3');
  });
});

/**
 * The navigation mode is derived from the toolbar, never passed per route: a
 * filter bar means the visitor is scrolling a stream (append sentinel, no
 * pager), anything else means explicit pages. Both halves are asserted, so a
 * mode that silently disappears cannot pass as the other one.
 */
describe('the loop mode follows the toolbar', () => {
  it('appends the next page while the filter bar owns the toolbar', () => {
    const html = renderLoop(loopChips(15), { hasNext: false });
    expect(html).toContain(copy.posts.noMore);
    expect(html).not.toContain(copy.common.pagination);
  });

  it('renders the pager buttons for a heading-only list', () => {
    const html = renderLoop([], { heading: copy.posts.title });
    expect(html).toContain(copy.common.pagination);
    expect(html).not.toContain(copy.posts.noMore);
  });
});

/**
 * The paper card recipe (DESIGN.md §2 卡片配方): no resting hairline — a
 * transparent 1px border that only lights up on hover — the 6px radius, the
 * 16:10 media box that clips the hover zoom, and the 20px grid gap.
 * Asserted on the SSR markup so a later utility shuffle cannot quietly bring
 * the boxed look back.
 */
describe('the loop card keeps the paper recipe', () => {
  it('renders the borderless card with 16:10 clipped media and the airy gap', () => {
    const html = renderLoop([], {
      heading: copy.posts.title,
      view: 'grid',
      item: {
        thumbnail: { url: '/media/probe.jpg', alt: '封面', width: 320, height: 200 },
      },
    });
    expect(html).toContain('border border-transparent');
    // Hover is an elevation step, not a hairline: no border colour on hover.
    expect(html).toContain('hover:shadow-sm');
    expect(html).not.toContain('hover:border-body-muted');
    expect(html).toContain('rounded-lg');
    expect(html).toContain('aspect-[16/10] w-full shrink-0 overflow-hidden');
    expect(html).toContain('group-hover:scale-[1.04]');
    expect(html).toContain('grid grid-cols-2 gap-5');
    // Column count follows the content width, not the viewport (the shell
    // sidebar already eats 190px of every desktop width).
    expect(html).toContain('@container');
    expect(html).toContain('@2xl:grid-cols-3');
    // The standing heading wears the 50px baseline rule; the sentence voice keeps
    // the real 500 weight (Station Sans ships no 600/700).
    expect(html).toContain('after:w-[50px]');
    expect(html).toContain('font-medium');
    // Hover text colour is the site theme colour, never a grey substitute.
    expect(html).toContain('group-hover:text-primary');
    expect(html).toContain('tabular-nums');
  });
});

/** Minimal detail fixture for the prose surface: ArticleBody reads only the
    body HTML, the id and the two gate flags, so the rest of the DTO stays a
    cast. */
function prosePost(html: string, state: { gated?: boolean; locked?: boolean } = {}): PostDetail {
  return {
    id: 7,
    content: { html },
    gated: state.gated ?? false,
    locked: state.locked ?? false,
  } as unknown as PostDetail;
}

describe('the article body keeps its outbound links server-rendered', () => {
  it('renders the real href and the rel stamp, with no bubble in the SSR output', () => {
    const html = renderToString(
      createElement(ArticleBody, {
        post: prosePost('<p><a href="https://other.example/x">外部</a></p>'),
        locale,
      }),
    );
    // Progressive enhancement (UX.md §7): the href stays real, so a no-JS
    // visitor keeps a working link and a crawler keeps seeing one.
    expect(html).toContain('href="https://other.example/x"');
    expect(html).toContain('rel="nofollow noopener noreferrer"');
    // The bubble is client state — nothing of it belongs in the SSR output.
    expect(html).not.toContain(copy.common.leavingSite);
    expect(html).not.toContain(copy.common.openExternal);
  });
});

describe('the body states share one start line', () => {
  it('hands a locked body to the unlock gate, with no second prose path', () => {
    const html = renderToString(
      createElement(ArticleBody, { post: prosePost('<p>x</p>', { locked: true }), locale }),
    );
    expect(html).toContain(copy.posts.lockedTitle);
    // Locked means no prose shell — and no extra top inset either: the three
    // body states all start at the shell's CardContent padding (DESIGN.md §2).
    expect(html).not.toContain('prose-content');
    expect(html).not.toContain('mt-6');
  });

  it('hands a gated body to the visibility notice', () => {
    const html = renderToString(
      createElement(ArticleBody, { post: prosePost('<p>x</p>', { gated: true }), locale }),
    );
    expect(html).toContain(copy.posts.gatedLoginTitle);
    expect(html).not.toContain('prose-content');
  });
});

/**
 * Static nets for the same mistake, scanned over the island sources AND the
 * shadcn ui/ parts (the Toaster in ui/sonner reads `document` in its render
 * path — legally, behind a `typeof` guard — which is exactly the kind of
 * thing the islands-only walk could not see). The render test above is the
 * reliable one — these are heuristics with a named escape hatch: an island
 * that needs browser state must be handed it as a prop (shells resolve
 * cookies server-side, e.g. user.softNsfw), because islands never render on
 * the client alone.
 *
 *  1. No cookie reads in a component at all. The outage read sat in a helper
 *     called from a useState initializer, so a rule that only looked at the
 *     initializer itself missed it; cookies are server state and the shell
 *     is the one place that reads them (lib/nsfw.ts).
 *  2. No browser global written straight into a lazy useState initializer —
 *     a regex cannot follow a helper call, hence rule 1.
 */
const COOKIE_READ = /document\.cookie(?!\s*[+]?=)/;
const LAZY_INITIALIZER_WITH_BROWSER_GLOBAL =
  /useState\s*(?:<[^<>]*>)?\s*\(\s*\(\s*\)\s*=>[^;]{0,300}?\b(document|window|localStorage|sessionStorage)\s*\./;

const ROOT = join(import.meta.dirname, '..');
const ISLANDS = join(ROOT, 'src/components/islands');
const UI_PARTS = join(ROOT, 'src/components/ui');

/** Comments (including this file's own prose about cookies) must not trip a
    scan that greps source text. Only whole comment lines are dropped, so a
    `://` inside a URL string cannot swallow live code. */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function componentSources(): Array<[string, string]> {
  return [...walk(ISLANDS), ...walk(UI_PARTS)].map((file) => [
    relative(ROOT, file).split(sep).join('/'),
    withoutComments(readFileSync(file, 'utf-8')),
  ]);
}

describe('islands and ui parts keep browser state out of the render path', () => {
  it('never reads a cookie (the shell resolves it and passes a prop)', () => {
    const hits = componentSources()
      .filter(([, text]) => COOKIE_READ.test(text))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });

  it('never sniffs the environment in a component (SSR throws; locales ride props)', () => {
    // The 2026-09-28 outage shape: `localeTag || navigator.language` is a
    // hydration/SSR crash the moment one caller passes an empty string.
    // The rule targets environment reads (locale/agent/geolocation), not
    // API calls like navigator.clipboard inside event handlers. History:
    // the pre-2026-10-03 regex carried a stray literal backspace and never
    // matched anything — a silently dead guard this rewrite revived.
    const hits = componentSources()
      .filter(([, text]) =>
        /navigator\s*\.\s*(languages?|userAgent|platform|geolocation)\b/.test(text),
      )
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });

  it('never reaches a browser global from a useState lazy initializer', () => {
    const hits = componentSources()
      .filter(([, text]) => LAZY_INITIALIZER_WITH_BROWSER_GLOBAL.test(text))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });
});

describe('detail sample readability', () => {
  it('guest comments retain visible labels associated with distinct fields in each instance', () => {
    const settings: SiteComments = {
      requireNameEmail: true,
      commentMaxLinks: 2,
      moderation: false,
      previouslyApproved: false,
      threadComments: true,
      threadCommentsDepth: 3,
      pageComments: true,
      commentsPerPage: 10,
      defaultCommentsPage: 'newest',
      commentOrder: 'desc',
      commentRegistration: false,
    };
    const props = {
      postId: 7,
      initial: [],
      pagination: { page: 1, totalPages: 1, hasNext: false },
      total: 0,
      order: 'desc' as const,
      perPage: 10,
      settings,
      loggedIn: false,
      locale,
    };
    const html = renderToString(
      createElement(
        'div',
        null,
        createElement(CommentSection, props),
        createElement(CommentSection, { ...props, postId: 8 }),
      ),
    );
    const labels = [
      ...html.matchAll(/<label\b[^>]*for="([^"]+)"[^>]*>([\s\S]*?)<\/label>/g),
    ].filter((match) => [copy.comments.guestName, copy.comments.guestEmail].includes(match[2]!));
    expect(labels).toHaveLength(4);
    expect(new Set(labels.map((match) => match[1])).size).toBe(4);
    for (const label of labels) expect(html).toContain(`id="${label[1]}"`);
  });

  it('renders the complete detail heading without a truncation rule on its title', () => {
    const title = 'A complete resource title '.repeat(20);
    const post = {
      ...loopItem(7),
      title,
      type: 'resource',
      publishedAt: '2026-11-17T10:00:00+08:00',
      readingMinutes: 1,
      tags: [],
      excerpt: '',
      hasManualExcerpt: false,
    } as unknown as PostDetail;
    const html = renderToString(
      createElement(SimpleHeader, { post, locale, basePath: '/resources/' }),
    );
    const heading = /<h1([^>]*)>([\s\S]*?)<\/h1>/.exec(html);
    expect(heading?.[2]).toBe(title);
    expect(heading?.[1]).not.toMatch(/truncate|line-clamp|whitespace-nowrap/);
  });
});
