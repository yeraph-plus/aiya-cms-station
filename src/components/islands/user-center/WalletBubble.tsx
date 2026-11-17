import { useEffect, useRef, useState } from 'react';

import { CoinsIcon, CrownIcon, LoaderCircleIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { MembershipModal } from '@/components/islands/membership/MembershipModal';
import { membershipStateSchema, type MembershipState } from '@/lib/core/contracts';
import { apiErrorCopy } from '@/lib/feedback';
import { t, type Locale } from '@/lib/i18n';
import { activeMembershipTier, displayDay } from '@/lib/membership';
import { DEFAULT_TIMEZONE } from '@/lib/format';
import Spinner from '@/components/islands/Spinner';

/** The local marker that today's auto check-in attempt already happened. */
const checkinMarker = (): string => `aiya-checkin-${new Date().toISOString().slice(0, 10)}`;

/**
 * Credit wallet bubble, the third shell bubble next to notifications and the
 * user menu. The trigger shows the live balance; the popover pairs the
 * balance with the currently effective plan, then the daily check-in. The
 * membership entry (opening the purchase modal) is NOT inside the popover —
 * on desktop it is a header button right after the credits chip (action row
 * reads 积分 → 会员): active members see their tier name, everyone else the
 * join CTA. Mobile renders the credits chip only; its membership entry is the
 * avatar dropdown's `aiya:open-membership` item while this island still hosts
 * the modal for that bridge. Renders only for signed-in visitors (UserCenter).
 *
 * "Already claimed today" stays the backend's call — a 409 settles it, the
 * island never guesses from the clock. Active sponsors additionally get the
 * day's check-in performed for them: on mount, an active membership with an
 * open check-in policy triggers one automatic attempt, guarded by a local
 * once-per-day marker so page navigation never re-fires it. Desktop opens the
 * popover so the result is visible; mobile leaves the page unobstructed and
 * lets the toast + chip balance carry the outcome.
 */
/** Daily auto-checkin marker; guarded reads/writes (private mode throws). */
function readCheckinMarker(): string | null {
  try {
    return localStorage.getItem(checkinMarker());
  } catch {
    return null;
  }
}

function writeCheckinMarker(): void {
  try {
    localStorage.setItem(checkinMarker(), '1');
  } catch {
    /* storage unavailable — the backend dedups anyway */
  }
}

export function WalletBubble({
  locale,
  timezone,
  initialTierName = null,
  variant = 'desktop',
}: {
  locale: Locale;
  timezone?: string;
  /** Shell-resolved active tier name, shown before the live fetch settles. */
  initialTierName?: string | null;
  /** Mobile renders the credits chip only; the membership entry stays in the
      avatar dropdown (the modal is still hosted here for that bridge). */
  variant?: 'desktop' | 'mobile';
}) {
  const dict = t(locale);
  const copy = dict.membership;
  const [open, setOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [membership, setMembership] = useState<MembershipState | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [balance, setBalance] = useState<number | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const checkinLock = useRef(false);
  const walletRead = useRef(0);

  /**
   * One check-in attempt serving two attention contexts (UX.md §1): the
   * automatic page-load attempt fires while the visitor may be anywhere —
   * it toasts on top of the inline notice; a manual click happens with the
   * bubble open and its notice in view, so the toast would only double the
   * line the visitor is already reading.
   */
  const claimCheckin = async (
    channel: 'auto' | 'manual',
  ): Promise<'granted' | 'done' | 'failed' | null> => {
    if (checkinLock.current) return null;
    checkinLock.current = true;
    setCheckinBusy(true);
    setNotice(null);
    setNoticeError(false);
    try {
      // The JSON content type keeps this POST out of Astro's form-submission
      // CSRF check, which would otherwise demand an Origin header too.
      const response = await fetch('/api/credits/checkin/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        grant?: { granted: number; balance: number };
        code?: string;
      } | null;
      if (json?.ok && json.grant) {
        // An older wallet read must not overwrite the newly granted balance.
        walletRead.current++;
        setBalance(json.grant.balance);
        setState('ready');
        setDone(true);
        setNotice(copy.checkinGranted(json.grant.granted));
        if (channel === 'auto') toast.success(copy.checkinGranted(json.grant.granted));
        return 'granted';
      }
      if (json?.code === 'aiya_credit_checkin_done') {
        setDone(true);
        setNotice(copy.checkinDone);
        if (channel === 'auto') toast.info(copy.checkinDone);
        return 'done';
      }
      setNoticeError(true);
      setNotice(apiErrorCopy(json?.code, locale));
      if (channel === 'auto') toast.error(apiErrorCopy(json?.code, locale));
      return 'failed';
    } catch {
      setNoticeError(true);
      setNotice(dict.errors.generic);
      if (channel === 'auto') toast.error(dict.errors.generic);
      return 'failed';
    } finally {
      checkinLock.current = false;
      setCheckinBusy(false);
    }
  };

  const applyMembership = (next: MembershipState) => {
    setMembership(next);
    setBalance(next.balance);
    setState('ready');
  };

  const fetchWallet = async (): Promise<MembershipState | null> => {
    const sequence = ++walletRead.current;
    setState('loading');
    try {
      const response = await fetch('/api/membership/');
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        membership?: MembershipState;
      } | null;
      if (sequence !== walletRead.current) return null;
      if (
        response.ok &&
        json?.ok &&
        json.membership &&
        membershipStateSchema.safeParse(json.membership).success
      ) {
        applyMembership(json.membership);
        return json.membership;
      }
      setState('error');
      return null;
    } catch {
      if (sequence === walletRead.current) setState('error');
      return null;
    }
  };
  useEffect(
    () => () => {
      walletRead.current++;
    },
    [],
  );

  // Same hidden-instance rule as the notification bubble: both shells mount
  // the island and the shell CSS hides exactly one — a display:none instance
  // skips the fetch; opening the popover always refreshes. The visible one
  // also runs the sponsor's automatic daily check-in: active membership +
  // open policy + no local marker for today = one silent attempt, with the
  // popover opening so the grant (or the backend's 409) stays visible.
  useEffect(() => {
    if (rootRef.current && rootRef.current.getClientRects().length === 0) return;
    void (async () => {
      const next = await fetchWallet();
      if (next !== null && next.active && next.checkin.enabled && !readCheckinMarker()) {
        // Desktop surfaces the grant inline by opening the popover; mobile
        // keeps the first paint unobstructed and lets the toast carry the
        // outcome (the chip balance updates either way).
        if (variant === 'desktop') setOpen(true);
        const result = await claimCheckin('auto');
        // Mark only after the backend settled the day (grant or 409): a
        // network blip must not burn the day's only automatic attempt — the
        // backend dedups anyway, so erring toward another attempt is safe.
        if (result === 'granted' || result === 'done') {
          writeCheckinMarker();
        }
      }
    })();
  }, []);

  const handleOpen = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setState('loading');
    void fetchWallet();
  };

  // Dropdown bridge: UserMenu's membership entry dispatches this blind. The
  // hidden-instance guard mirrors the auth bridge — a display:none twin
  // (viewport cross-over) must not open a second modal on top.
  useEffect(() => {
    const open = () => {
      if (rootRef.current && rootRef.current.getClientRects().length === 0) return;
      setPlansOpen(true);
    };
    window.addEventListener('aiya:open-membership', open);
    return () => window.removeEventListener('aiya:open-membership', open);
  }, []);

  const runCheckin = async () => {
    const result = await claimCheckin('manual');
    // A manual click shares the auto path's daily marker only when the
    // backend settled the day (granted or 409); failures stay re-clickable.
    if (result === 'granted' || result === 'done') writeCheckinMarker();
  };

  const shown = balance ?? membership?.balance ?? null;
  const checkin = membership?.checkin;
  // The currently effective plan: the queue row whose window contains now.
  // Shared with the shell's SSR badge so both labels agree on the boundary.
  const currentPlan = activeMembershipTier(membership);
  // Before the live read settles, trust the shell-resolved tier name; once it
  // settles, the fetched queue is authoritative (a failed read keeps the
  // shell label rather than flipping a member to the join CTA).
  const membershipLabel =
    currentPlan?.tierName ||
    (state === 'ready' ? copy.joinMembership : initialTierName || copy.joinMembership);

  return (
    /* inline-flex: the span carries the credits chip and (desktop only) the
       sponsor button — as a flex item it would blockify and stack them
       vertically without it. */
    <span ref={rootRef} className="inline-flex items-center gap-1">
      <Popover open={open} onOpenChange={handleOpen}>
        {/* Tooltip context wraps from OUTSIDE the trigger chain: the two
            Radix triggers must nest directly (PopoverTrigger >
            TooltipTrigger > button) or the popover's click/ref dies in the
            non-spreading Tooltip.Root. */}
        <Tooltip>
          <PopoverTrigger asChild>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={copy.walletOpen}
                className={`flex cursor-pointer items-center gap-1 rounded-md px-2 text-sm text-foreground outline-none hover:bg-secondary focus-visible:outline-2 focus-visible:outline-focus-blue ${
                  variant === 'mobile' ? 'h-10' : 'h-8'
                }`}
              >
                <CoinsIcon className="size-4" aria-hidden="true" />
                {shown !== null && <span className="font-medium tabular-nums">{shown}</span>}
              </button>
            </TooltipTrigger>
          </PopoverTrigger>
          <TooltipContent>{copy.walletOpen}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" sideOffset={8} className="w-80 overflow-hidden p-0">
          {/* Layer 1: the balance with its unit, the effective plan
              underneath. */}
          <div className="flex items-baseline gap-x-1.5 px-4 pt-3">
            <span className="text-2xl font-semibold tabular-nums text-foreground">
              {shown !== null ? shown : '—'}
            </span>
            <span className="text-sm text-body-muted">{copy.balanceUnit}</span>
          </div>
          <div className="px-4 pb-3">
            {state === 'loading' && <Spinner label={copy.ledgerLoading} />}
            {state === 'error' && (
              <div className="flex flex-col items-start gap-2">
                <p role="alert" className="text-xs text-error">
                  {copy.walletLoadFailed}
                </p>
                <Button variant="outline" size="sm" onClick={() => void fetchWallet()}>
                  {dict.common.retry}
                </Button>
              </div>
            )}
            {state === 'ready' && (
              <p className="text-xs text-body-muted">
                {currentPlan
                  ? `${currentPlan.tierName} · ${copy.statusActive}${
                      currentPlan.endsAt
                        ? ` · ${copy.expiresLabel} ${displayDay(currentPlan.endsAt, locale, timezone ?? DEFAULT_TIMEZONE)}`
                        : ''
                    }`
                  : copy.statusInactive}
              </p>
            )}
          </div>
          <Separator />
          {/* Layer 2: the daily check-in. Hidden entirely while the site's
              policy has it off; the button disappears once the day is
              claimed, leaving the outcome in its place. */}
          <div className="px-4 py-3">
            {state === 'ready' && checkin?.enabled && !done && (
              <>
                <p className="text-xs leading-5 text-body-muted">
                  {copy.checkinPolicy(checkin.credits, checkin.validityDays)}
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="mt-2 w-full"
                  disabled={checkinBusy}
                  onClick={() => void runCheckin()}
                >
                  {checkinBusy && (
                    <LoaderCircleIcon className="size-4 animate-spin" aria-hidden="true" />
                  )}
                  {copy.checkinAction}
                </Button>
              </>
            )}
            {notice && (
              <p
                role={noticeError ? 'alert' : 'status'}
                className={noticeError ? 'text-sm text-error' : 'text-sm text-foreground'}
              >
                {notice}
              </p>
            )}
            {state === 'ready' && !checkin?.enabled && !notice && (
              <p className="text-xs leading-5 text-body-muted">{copy.checkinClosed}</p>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {/* The membership entry, AFTER the credits chip: crowned header
          button — active members see their tier name, everyone else the
          join CTA. Mobile hides it; the dropdown's membership item owns that
          entry while this island still hosts the modal it opens. */}
      {variant === 'desktop' && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setPlansOpen(true)}
              aria-label={membershipLabel}
              className="flex h-8 max-w-40 cursor-pointer items-center gap-1 rounded-md px-2 text-sm text-foreground outline-none hover:bg-secondary focus-visible:outline-2 focus-visible:outline-focus-blue"
            >
              <CrownIcon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{membershipLabel}</span>
            </button>
          </TooltipTrigger>
          <TooltipContent>{membershipLabel}</TooltipContent>
        </Tooltip>
      )}
      <MembershipModal open={plansOpen} onOpenChange={setPlansOpen} locale={locale} />
    </span>
  );
}
