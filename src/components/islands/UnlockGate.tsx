import { useState } from 'react';

import { KeyRoundIcon, LoaderCircleIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { apiErrorCopy } from '@/lib/feedback';
import type { Locale } from '@/lib/i18n';

export interface UnlockGateProps {
  postId: number;
  /** The proxy failure's error code renders through the one error-copy exit
      (UX §1); `labels.failed` stays the fallback line for failures without a code. */
  locale: Locale;
  /** Post password badge copy rides from the summary; these are the panel strings. */
  labels: {
    title: string;
    description: string;
    placeholder: string;
    submit: string;
    failed: string;
  };
  /** The unlocked body HTML. It is handed up rather than rendered here so the
      unlocked body keeps the one prose path (container recipe + clipboard,
      lightbox and outbound-link bindings) — ARCHITECTURE 详情页约定. */
  onUnlocked: (html: string) => void;
}

/**
 * Password gate for locked post bodies. The backend deliberately plants no
 * cookie — every unlock POST carries the password and answers the unlocked
 * detail in the same response, so the panel swaps the body in place and a
 * cold reload simply re-asks (server semantics, mirrored client-side).
 */
export default function UnlockGate({ postId, locale, labels, onUnlocked }: UnlockGateProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const unlock = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || password === '') return;
    setBusy(true);
    setFailed(null);
    try {
      const response = await fetch(`/api/content/${postId}/unlock/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        post?: { content?: { html?: string } };
      } | null;
      const body = json?.post?.content?.html;
      if (json?.ok && typeof body === 'string') {
        onUnlocked(body);
      } else {
        setFailed(json?.code ? apiErrorCopy(json.code, locale) : labels.failed);
      }
    } catch {
      setFailed(labels.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Empty className="border border-dashed border-border bg-surface">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <KeyRoundIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{labels.title}</EmptyTitle>
        <EmptyDescription>{labels.description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <form
          onSubmit={(event) => void unlock(event)}
          className="flex w-full flex-col gap-2 sm:flex-row"
        >
          <Input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            maxLength={255}
            required
          />
          <Button type="submit" size="touch" disabled={busy || password === ''}>
            {busy && (
              <LoaderCircleIcon
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden="true"
              />
            )}
            {labels.submit}
          </Button>
        </form>
        {failed && (
          <p role="alert" className="text-sm text-error">
            {failed}
          </p>
        )}
      </EmptyContent>
    </Empty>
  );
}
