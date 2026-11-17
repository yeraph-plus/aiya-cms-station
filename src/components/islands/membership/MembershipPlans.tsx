import { useId, useRef, useState } from 'react';

import { LoaderCircleIcon, TicketIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import type { Tier } from '@/lib/core/contracts';
import { apiErrorCopy } from '@/lib/feedback';
import EmptyNote from '@/components/islands/EmptyNote';
import { t, type Locale } from '@/lib/i18n';
import { paymentMethods, purchasableTiers, sellsOnAfdian, showsPrice } from '@/lib/membership';
import type { MembershipCheckout } from './useMembershipCheckout';

/**
 * Copy comes from the dictionary the island imports itself — the same shape
 * `t(locale).membership` returns, so it cannot drift. Island props are JSON
 * only: handing functions across that boundary loses them silently (they are
 * present during SSR and `undefined` after hydration), which blanks the tree.
 */
export type MembershipCopy = ReturnType<typeof t>['membership'];

export interface Channels {
  epay: boolean;
  afdian: boolean;
  /** Frozen v1 wire field: the backend always sends '' since the Afdian
      plans became ordinary rows — never read it. */
  afdianTierKey: string;
  methods: ('alipay' | 'wxpay' | 'usdt')[];
}

function money(price: number): string {
  return Number.isInteger(price) ? String(price) : price.toFixed(2);
}

/** Purchase-cycle presets: three radio tiers instead of a 1-12 select. */
const CYCLE_CHOICES: readonly number[] = [1, 3, 12];

/**
 * One plan card: the (backend-configured) facts up top, a separator, then the
 * interactive half — the payment channel radio and the buy actions. The buyer
 * picks the cycle count (1-12, default 1 — the backend re-validates at order
 * time) and how to pay.
 *
 * A plan names the channels that sell it (`tier.channels`): a cashier plan
 * gets the price, the cycle picker and the submit button; an Afdian plan has
 * none of those (the amount and the cycle count live on the platform page) and
 * only gets the jump button. That is why the card, not a "which tier is the
 * Afdian one" comparison, drives every action.
 */
function PlanCard({
  tier,
  channels,
  copy,
  message,
  checkout,
}: {
  tier: Tier;
  channels: Channels;
  copy: MembershipCopy;
  message: (code?: string | null) => string;
  checkout: MembershipCheckout;
}) {
  const planId = useId();
  const priced = showsPrice(tier);
  const onAfdian = sellsOnAfdian(channels, tier);
  const methods = paymentMethods(channels, tier);
  const [method, setMethod] = useState<string>(methods[0] ?? '');
  const [cycles, setCycles] = useState(1);
  const active = checkout.pending?.tierKey === tier.key ? checkout.pending : null;
  const busy = checkout.pending !== null;
  const selectedMethod = active?.kind === 'epay' ? active.channel : method;
  const selectedCycles = active?.kind === 'epay' ? active.cycles : cycles;
  const error = checkout.error?.tierKey === tier.key ? message(checkout.error.code) : null;

  const methodLabels: Record<string, string> = {
    alipay: copy.channelAlipay,
    wxpay: copy.channelWxpay,
    usdt: copy.channelUsdt,
  };

  return (
    <Card aria-busy={active !== null} aria-labelledby={`${planId}-name`}>
      <CardHeader className="pt-6 pb-5">
        {/* The facts: name / the big cycle-inclusive total with the per-cycle
            small print beside it (cashier plans only — an Afdian plan states
            no amount here, the platform owns it) / the reset cadence on its
            own line / the configured blurb (line breaks preserved). */}
        <CardTitle id={`${planId}-name`} className="break-words text-base">
          {tier.name}
        </CardTitle>
        {priced && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <p className="text-3xl font-semibold tracking-tight">
              {copy.tierPrice(money(tier.price * selectedCycles))}
            </p>
            <span className="text-xs text-body-muted">{copy.tierPricePer(money(tier.price))}</span>
          </div>
        )}
        <CardDescription>{copy.tierReset(tier.cycleDays)}</CardDescription>
        {tier.description !== '' && (
          <CardDescription className="mt-4 leading-relaxed whitespace-pre-line">
            {tier.description}
          </CardDescription>
        )}
      </CardHeader>
      <Separator />
      <CardContent className="pt-5 pb-5">
        {methods.length > 0 ? (
          <FieldSet className="gap-0">
            <FieldLegend className="sr-only">
              {tier.name} · {copy.channelLabel}
            </FieldLegend>
            <RadioGroup
              aria-label={`${tier.name} · ${copy.channelLabel}`}
              value={selectedMethod}
              disabled={busy}
              onValueChange={setMethod}
              className="flex flex-row flex-wrap gap-2"
            >
              {methods.map((value) => (
                <Label
                  key={value}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-normal has-[button[data-state=checked]]:border-primary/60 has-[button[data-state=checked]]:bg-primary/5"
                >
                  <RadioGroupItem value={value} />
                  {methodLabels[value]}
                </Label>
              ))}
            </RadioGroup>
          </FieldSet>
        ) : (
          <p className="text-sm text-body-muted">{priced ? copy.channelEmpty : copy.afdianNote}</p>
        )}
      </CardContent>
      <CardFooter className="flex-col gap-2 pb-6">
        {priced && (
          <FieldSet className="w-full gap-0">
            <FieldLegend variant="label" className="mb-0">
              {copy.cyclesLabel}
            </FieldLegend>
            {/* Compact text pills — the radio dot is sr-only (a card column is
                ~15rem wide; three dotted pills would wrap). The checked state
                reads through the primary border/tint/weight instead. */}
            <RadioGroup
              aria-label={`${tier.name} · ${copy.cyclesLabel}`}
              value={String(selectedCycles)}
              disabled={busy}
              onValueChange={(value) => setCycles(Number(value))}
              className="mt-1.5 flex flex-row flex-wrap gap-1.5"
            >
              {CYCLE_CHOICES.map((n) => (
                <Label
                  key={n}
                  className="flex cursor-pointer items-center rounded-md border border-border px-2 py-1.5 text-sm font-normal transition-colors has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-focus-blue has-[button[data-state=checked]]:border-primary has-[button[data-state=checked]]:bg-primary/10 has-[button[data-state=checked]]:font-medium has-[button[data-state=checked]]:text-primary"
                >
                  <RadioGroupItem value={String(n)} className="sr-only" />
                  {copy.cyclesOption(n)}
                </Label>
              ))}
            </RadioGroup>
          </FieldSet>
        )}
        {priced && (
          <Button
            type="button"
            className="w-full"
            disabled={busy || methods.length === 0}
            onClick={() =>
              void checkout.start({
                kind: 'epay',
                tierKey: tier.key,
                channel: method,
                cycles,
                returnUrl: window.location.href,
              })
            }
          >
            {active?.kind === 'epay' && (
              <LoaderCircleIcon
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden="true"
              />
            )}
            {copy.buyAction}
          </Button>
        )}
        {onAfdian && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() => void checkout.start({ kind: 'afdian', tierKey: tier.key })}
          >
            {active?.kind === 'afdian' && (
              <LoaderCircleIcon
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden="true"
              />
            )}
            {copy.afdianAction}
          </Button>
        )}
        {error && (
          <p role="alert" className="w-full text-sm text-error">
            {error}
          </p>
        )}
      </CardFooter>
    </Card>
  );
}

/**
 * The purchase surface inside the membership modal: plan cards plus the
 * standalone activation form (redeem code or Afdian order number). It
 * renders only for signed-in visitors — the wallet bubble is the one host.
 */
export function MembershipPlans({
  locale,
  channels,
  items,
  checkout,
}: {
  locale: Locale;
  channels: Channels;
  items: Tier[];
  checkout: MembershipCheckout;
}) {
  const dict = t(locale);
  const copy = dict.membership;
  const message = (code?: string | null) => apiErrorCopy(code, locale);

  const [redeemChannel, setRedeemChannel] = useState<'redeem' | 'afdian'>('redeem');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemNotice, setRedeemNotice] = useState<string | null>(null);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const redeemLock = useRef(false);
  const redeemId = useId();

  const tiers = purchasableTiers(items);

  const runRedeem = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (redeemLock.current) return;
    // React only carries currentTarget through the synchronous dispatch —
    // after the await it is null, so the form handle must be captured up
    // front or the post-success reset() throws and paints the generic
    // error right under the success notice.
    const form = event.currentTarget;
    const data = new FormData(form);
    const code = String(data.get('code') ?? '').trim();
    const buyer = String(data.get('buyer') ?? '').trim();
    if (code === '') return;
    redeemLock.current = true;
    setRedeemBusy(true);
    setRedeemError(null);
    setRedeemNotice(null);
    try {
      const response = await fetch('/api/credits/redeem/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          channel: redeemChannel,
          // Only the Afdian channel has a buyer to name.
          ...(redeemChannel === 'afdian' ? { buyer } : {}),
        }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        grant?:
          | { tierName: string; cycles: number }
          | { granted: number; balance: number; expiresAt: string };
        code?: string;
      } | null;
      if (json?.ok && json.grant) {
        // The backend answers by code kind — membership grants name the
        // queued tier, credit grants carry the balance they just created.
        if ('tierName' in json.grant) {
          setRedeemNotice(copy.redeemGranted(json.grant.tierName, json.grant.cycles));
        } else {
          setRedeemNotice(copy.redeemCredits(json.grant.granted));
        }
        form.reset();
      } else {
        setRedeemError(message(json?.code));
      }
    } catch {
      setRedeemError(dict.errors.generic);
    } finally {
      redeemLock.current = false;
      setRedeemBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {tiers.length === 0 ? (
        <EmptyNote className="px-6 py-8">{copy.tiersEmpty}</EmptyNote>
      ) : (
        // Three columns always visible; further cards (or a viewport too
        // narrow for three) overflow into a horizontal scroll, never a
        // second row.
        <div className="-mx-1 overflow-x-auto px-1 pb-2">
          <div className="grid auto-cols-[max(calc((100%-2rem)/3),15rem)] grid-flow-col gap-4">
            {tiers.map((tier) => (
              <PlanCard
                key={tier.key}
                tier={tier}
                channels={channels}
                copy={copy}
                message={message}
                checkout={checkout}
              />
            ))}
          </div>
        </div>
      )}

      <Separator />
      <section>
        <h3 className="flex items-center gap-2 text-base font-medium text-foreground">
          <TicketIcon className="size-4 text-primary" aria-hidden="true" />
          {copy.activationTitle}
        </h3>
        <p className="mt-1 text-sm text-body-muted">{copy.redeemDesc}</p>
        <form onSubmit={(event) => void runRedeem(event)} aria-busy={redeemBusy} className="mt-3">
          <FieldGroup className="gap-3 sm:flex-row sm:items-end">
            <Field className="sm:w-44">
              <FieldLabel htmlFor={`${redeemId}-channel`}>{copy.channelLabel}</FieldLabel>
              <Select
                value={redeemChannel}
                disabled={redeemBusy}
                onValueChange={(value) => setRedeemChannel(value as typeof redeemChannel)}
              >
                <SelectTrigger id={`${redeemId}-channel`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="redeem">{copy.redeemTypeCode}</SelectItem>
                    <SelectItem value="afdian">{copy.redeemTypeAfdian}</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field className="flex-1">
              <FieldLabel htmlFor={`${redeemId}-code`}>
                {redeemChannel === 'redeem' ? copy.redeemTypeCode : copy.redeemTypeAfdian}
              </FieldLabel>
              <Input
                id={`${redeemId}-code`}
                name="code"
                required
                disabled={redeemBusy}
                autoComplete="off"
                placeholder={
                  redeemChannel === 'redeem' ? copy.redeemPlaceholder : copy.redeemAfdianPlaceholder
                }
              />
            </Field>
            <Button type="submit" disabled={redeemBusy}>
              {redeemBusy && (
                <LoaderCircleIcon
                  data-icon="inline-start"
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {copy.redeemAction}
            </Button>
          </FieldGroup>
          {redeemChannel === 'afdian' && (
            <Field className="mt-3">
              <FieldLabel htmlFor={`${redeemId}-buyer`}>{copy.redeemBuyerLabel}</FieldLabel>
              <Input
                id={`${redeemId}-buyer`}
                name="buyer"
                disabled={redeemBusy}
                autoComplete="off"
                aria-describedby={`${redeemId}-buyer-hint`}
                placeholder={copy.redeemBuyerPlaceholder}
              />
              <p id={`${redeemId}-buyer-hint`} className="mt-1 text-xs text-body-muted">
                {copy.redeemBuyerHint}
              </p>
            </Field>
          )}
        </form>
        {redeemNotice && (
          <p role="status" className="mt-3 text-sm text-foreground">
            {redeemNotice}
          </p>
        )}
        {redeemError && (
          <p role="alert" className="mt-3 text-sm text-error">
            {redeemError}
          </p>
        )}
      </section>
    </div>
  );
}
