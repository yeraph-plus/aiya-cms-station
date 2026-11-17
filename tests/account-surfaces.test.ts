import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FeedRow } from '@/components/islands/user-center/NotificationPopover';
import NotificationFeed from '@/components/islands/user-center/NotificationFeed';
import WalletPanel from '@/components/islands/user-center/WalletPanel';
import { MembershipPlans } from '@/components/islands/membership/MembershipPlans';
import type { MembershipState, Tier } from '@/lib/core/contracts';
import { t } from '@/lib/i18n';

const copy = t('zh_CN');
const notification = {
  id: 7,
  title: '<a href="https://example.com/">很长的通知标题</a>',
  body: '第一行\n第二行\n最后一行',
  createdAt: '2026-11-18T00:00:00Z',
};
const tier: Tier = {
  key: 'test',
  name: '测试会员',
  price: 10,
  cycleDays: 30,
  creditsPerCycle: 5,
  enabled: true,
  description: '',
  channels: ['epay'],
};
const renderPlans = () =>
  createElement(MembershipPlans, {
    locale: 'zh_CN',
    channels: { epay: true, afdian: false, afdianTierKey: '', methods: ['alipay', 'wxpay'] },
    items: [tier],
    checkout: { pending: null, error: null, start: async () => {} },
  });

describe('notification / wallet / membership semantics', () => {
  it('keeps compact previews but exposes the complete title and body on the full feed', () => {
    const preview = renderToStaticMarkup(
      createElement(FeedRow, { item: notification, localeTag: 'zh-CN' }),
    );
    const full = renderToStaticMarkup(
      createElement(FeedRow, { item: notification, localeTag: 'zh-CN', full: true }),
    );
    expect(preview).toContain('truncate');
    expect(preview).toContain('line-clamp-2');
    expect(full).not.toContain('truncate');
    expect(full).not.toContain('line-clamp');
    expect(full).toContain('whitespace-pre-line');
    expect(full).toContain('最后一行');
    expect(full).toContain('<time dateTime=');
  });
  it('renders a valid loading status before the notification page hydrates', () => {
    const html = renderToStaticMarkup(
      createElement(NotificationFeed, { copy: copy.shell, locale: 'zh_CN', localeTag: 'zh-CN' }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain(copy.shell.notificationsLoading);
    expect(html).not.toContain('<p class="px-6 py-12');
  });
  it('names both membership radio groups and carries visible keyboard focus to cycle pills', () => {
    const html = renderToStaticMarkup(renderPlans());
    expect(html).toContain('aria-label="测试会员 · 支付方式"');
    expect(html).toContain('aria-label="测试会员 · 购买周期"');
    expect(html.match(/<fieldset/g)).toHaveLength(2);
    expect(html).toContain('has-[button:focus-visible]:outline-2');
    expect(html).toContain('has-[button:focus-visible]:outline-focus-blue');
  });
  it('gives repeated redemption forms distinct label and description targets', () => {
    const html = renderToStaticMarkup(createElement(Fragment, null, renderPlans(), renderPlans()));
    const inputs = [...html.matchAll(/<input[^>]*id="([^"]+)"[^>]*name="code"/g)].map(
      (match) => match[1],
    );
    expect(inputs).toHaveLength(2);
    expect(new Set(inputs).size).toBe(2);
    for (const id of inputs) expect(html).toContain(`for="${id}"`);
  });
  it('wraps long ledger references and exposes dates and numeric amounts', () => {
    const html = renderToStaticMarkup(
      createElement(WalletPanel, {
        locale: 'zh_CN',
        timezone: 'Asia/Shanghai',
        membership: { queue: [] } as unknown as MembershipState,
        hasMore: true,
        entries: [
          {
            id: 1,
            direction: 'in',
            source: 'source'.repeat(20),
            ref: 'ref'.repeat(70),
            amount: 5,
            remaining: 5,
            createdAt: '2026-11-18T00:00:00Z',
            expiresAt: null,
          },
        ],
      }),
    );
    expect(html).toContain('min-w-0 break-words text-xs');
    expect(html).toContain('tabular-nums');
    expect(html).toContain('<time dateTime=');
    expect(html).toContain(copy.membership.ledgerMore);
  });
});
