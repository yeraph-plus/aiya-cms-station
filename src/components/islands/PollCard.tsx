import { useCallback, useEffect, useMemo, useState } from 'react';

import { CheckIcon, LoaderCircleIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { toastApiError } from '@/lib/feedback';
import { t, type Locale } from '@/lib/i18n';
import { displayDate } from '@/lib/format';

/** One GET /api/polls/{id} answer (the proxy unwraps the envelope). */
interface PollPayload {
  id: number;
  question: string;
  multiple: boolean;
  endsAt: string;
  closed: boolean;
  voterCount: number;
  options: { id: number; label: string; votes: number }[];
  viewerOptions: number[];
}

const EMPTY: PollPayload = {
  id: 0,
  question: '',
  multiple: false,
  endsAt: '',
  closed: false,
  voterCount: 0,
  options: [],
  viewerOptions: [],
};

async function loadPoll(pollId: number): Promise<PollPayload> {
  const response = await fetch(`/api/polls/${pollId}/`);
  const json = (await response.json().catch(() => null)) as (PollPayload & { ok?: boolean }) | null;
  if (!json?.ok || json.id !== pollId) throw new Error('poll read failed');
  return json;
}

async function submitVote(pollId: number, optionIds: number[]): Promise<PollPayload> {
  const response = await fetch(`/api/polls/${pollId}/vote/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: optionIds }),
  });
  const json = (await response.json().catch(() => null)) as
    (PollPayload & { ok?: boolean }) | { ok: false; code?: string } | null;
  if (!json?.ok) {
    const code = (json as { code?: string } | null)?.code;
    if (response.status === 401) {
      // Guests read, members vote — the click lands on the same auth gate
      // every other interaction surface opens.
      window.dispatchEvent(new CustomEvent('aiya:open-auth'));
      throw new Error('guest');
    }
    throw Object.assign(new Error('vote failed'), { code });
  }
  return json;
}

/**
 * One poll island, portal-mounted onto the body's `<aiya-poll>` marker:
 * the marker carries the instance id only — this card owns fetching the
 * tally and the ballot round trip. Guests see the live tally read-only
 * (their click opens the auth dialog); voters pick, submit, and change
 * their ballot until the deadline the backend enforces.
 */
export function PollCard({ pollId, locale }: { pollId: number; locale: Locale }) {
  const copy = t(locale);
  const [poll, setPoll] = useState<PollPayload>(EMPTY);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // Selection in the open ballot state; editing an existing ballot starts
  // from the stored one so a partial change never loses a vote by accident.
  const [selection, setSelection] = useState<number[]>([]);
  const [editing, setEditing] = useState(false);
  const hasBallot = poll.viewerOptions.length > 0;

  const refresh = useCallback(async () => {
    try {
      const next = await loadPoll(pollId);
      setPoll(next);
      setSelection(next.viewerOptions);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [pollId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const vote = async (optionIds: number[]) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await submitVote(pollId, optionIds);
      setPoll(next);
      setSelection(next.viewerOptions);
      setEditing(false);
      toast.success(copy.poll.thanks);
    } catch (error) {
      if ((error as { code?: string }).code !== undefined) {
        toastApiError((error as { code?: string }).code ?? null, locale);
      } else if ((error as Error).message !== 'guest') {
        toastApiError(null, locale);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggle = (optionId: number) => {
    if (poll.multiple) {
      setSelection((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId],
      );
      return;
    }
    void vote([optionId]);
  };

  const total = useMemo(
    () => poll.options.reduce((sum, option) => sum + option.votes, 0),
    [poll.options],
  );

  if (failed) {
    return <p className="text-sm text-body-muted">{copy.errors.generic}</p>;
  }
  if (poll.id === 0) {
    return <LoaderCircleIcon className="size-4 animate-spin text-body-muted" aria-hidden="true" />;
  }

  const showBallot = !poll.closed && (editing || !hasBallot);

  return (
    <div className="my-4 rounded-lg border border-border bg-surface p-4" data-poll>
      <p className="text-sm font-medium text-foreground">{poll.question}</p>
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-body-muted">
        <span>{poll.multiple ? copy.poll.multiple : copy.poll.single}</span>
        <span>{copy.poll.voters(poll.voterCount)}</span>
        {poll.endsAt !== '' && <span>{displayDate(poll.endsAt, locale)}</span>}
        {poll.closed && <span>{copy.poll.closed}</span>}
      </p>

      {showBallot ? (
        <div className="mt-3 space-y-2">
          {poll.options.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => toggle(option.id)}
              disabled={busy}
              aria-pressed={selection.includes(option.id)}
              className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                selection.includes(option.id)
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-body hover:border-primary'
              }`}
            >
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${
                  selection.includes(option.id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border'
                }`}
                aria-hidden="true"
              >
                {selection.includes(option.id) && <CheckIcon className="size-3" />}
              </span>
              {option.label}
            </button>
          ))}
          {poll.multiple && (
            <Button
              type="button"
              size="sm"
              onClick={() => void vote(selection)}
              disabled={busy || selection.length === 0}
            >
              {busy ? (
                <LoaderCircleIcon className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                copy.poll.vote
              )}
            </Button>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {poll.options.map((option) => {
            const chosen = poll.viewerOptions.includes(option.id);
            const percent = total > 0 ? Math.round((option.votes / total) * 100) : 0;
            return (
              <div
                key={option.id}
                className="relative overflow-hidden rounded-md border border-border"
              >
                <div
                  className={`absolute inset-y-0 left-0 ${chosen ? 'bg-primary/20' : 'bg-muted'}`}
                  style={{ width: `${percent}%` }}
                  aria-hidden="true"
                />
                <div className="relative flex items-center justify-between px-3 py-2 text-sm">
                  <span
                    className={`flex items-center gap-1.5 ${chosen ? 'font-medium text-foreground' : 'text-body'}`}
                  >
                    {chosen && (
                      <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    )}
                    {option.label}
                  </span>
                  <span className="text-xs text-body-muted">
                    {option.votes} · {percent}%
                  </span>
                </div>
              </div>
            );
          })}
          {!poll.closed && hasBallot && !editing && (
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
              {copy.poll.changeVote}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
