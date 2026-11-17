import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import Spinner from '@/components/islands/Spinner';
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { tiersPayloadSchema, type TiersPayload } from '@/lib/core/contracts';
import { apiErrorCopy } from '@/lib/feedback';
import { t, type Locale } from '@/lib/i18n';
import { MembershipPlans } from './MembershipPlans';
import { useMembershipCheckout, type MembershipCheckout } from './useMembershipCheckout';

/** Mounted with DialogContent: each opening starts with a fresh, non-actionable catalog. */
function MembershipCatalog({ locale, checkout }: { locale: Locale; checkout: MembershipCheckout }) {
  const dict = t(locale);
  const [tiers, setTiers] = useState<TiersPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/membership/plans/', { signal: abort.signal });
        const json = (await response.json().catch(() => null)) as {
          ok?: boolean;
          tiers?: unknown;
          code?: string;
        } | null;
        if (abort.signal.aborted) return;
        const parsed = tiersPayloadSchema.safeParse(json?.tiers);
        // The proxy already decoded display text. Validate the shape without
        // applying its text transforms a second time to the rendered values.
        if (response.ok && json?.ok === true && parsed.success)
          setTiers(json.tiers as TiersPayload);
        else setError(json?.code ?? 'generic');
      } catch {
        if (!abort.signal.aborted) setError('generic');
      }
    })();
    return () => abort.abort();
  }, [attempt]);

  if (error !== null)
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-sm text-error">
          {apiErrorCopy(error, locale)}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setError(null);
            setAttempt((value) => value + 1);
          }}
        >
          {dict.common.retry}
        </Button>
      </div>
    );
  if (tiers === null)
    return (
      <div className="py-8 text-center">
        <Spinner label={dict.membership.modalLoading} />
      </div>
    );
  return (
    <MembershipPlans
      locale={locale}
      channels={tiers.channels}
      items={tiers.items}
      checkout={checkout}
    />
  );
}

/**
 * The membership purchase modal, hosted by the shell's wallet bubble: plan
 * cards plus the activation form live here instead of a /membership/ page.
 * The tier list is public, so it is fetched once per opening (fresh pricing,
 * no stale cache in a long-lived shell session) and the modal renders a
 * loading line while it arrives.
 */
export function MembershipModal({
  open,
  onOpenChange,
  locale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: Locale;
}) {
  const dict = t(locale);
  const copy = dict.membership;
  const checkout = useMembershipCheckout();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t(locale).shell.close} className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{copy.sponsorTitle}</DialogTitle>
          <DialogDescription>
            {copy.modalDescription}{' '}
            {/* Consultation handoff: closes this modal and opens the
                support-chat dialog through its bridge (one dialog at a
                time — the portals would otherwise stack in open order). */}
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                window.dispatchEvent(new CustomEvent('aiya:open-chat'));
              }}
              className="text-focus-blue underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-blue"
            >
              {copy.contactSupport}
            </button>
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {checkout.pending !== null && <Spinner label={copy.checkoutPending} />}
          {open && <MembershipCatalog key={locale} locale={locale} checkout={checkout} />}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
