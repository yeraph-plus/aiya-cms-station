import { useEffect, useRef, useState } from 'react';

import { LoaderCircleIcon } from 'lucide-react';

import AvatarDialog from '@/components/islands/user-center/AvatarDialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import Avatar from '@/components/islands/Avatar';
import Spinner from '@/components/islands/Spinner';
import type { AccountDeletionStatus } from '@/lib/core/contracts';
import { apiErrorCopy, toastApiError } from '@/lib/feedback';
import { t, type Locale, type SettingsCopy } from '@/lib/i18n';

export interface SettingsUser {
  nickname: string;
  email: string;
  url: string;
  description: string;
  locale: string;
  avatarUrl: string | null;
  /** "Always show NSFW content" (0.96.0) — the account-level hard switch. */
  showNsfw: boolean;
  /** Most recent sign-in, display-formatted server-side (0.136.0); '' when never. */
  lastLoginAt: string;
}

interface Props {
  user: SettingsUser;
  locale: Locale;
  localeOptions: ReadonlyArray<{ value: string; label: string }>;
  copy: SettingsCopy;
}

/**
 * Account settings: one card, three sections — 头像 / 基本资料 (fields in a
 * two-column grid from sm up) / 修改密码·邮箱. The account section merges
 * email and password changes behind ONE shared current-password field: the
 * submit auto-routes — a changed email PATCHes the profile (re-authenticated
 * by that password), filled password fields POST the password change (which
 * revokes every token upstream, so the client signs out and reloads).
 */
export default function SettingsPanel({ user, locale, localeOptions, copy }: Props) {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [email, setEmail] = useState(user.email);
  // The saved baseline the "email changed" detection compares against — it
  // moves when an email change commits, so a later retry never re-sends it.
  const [savedEmail, setSavedEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [profileState, setProfileState] = useState<'idle' | 'saved' | string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [accountState, setAccountState] = useState<'idle' | 'saved' | string | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  // The NSFW hard switch saves immediately (no form submit): it is a
  // standalone account flag, PATCHed as its own field.
  const [showNsfw, setShowNsfw] = useState<boolean>(user.showNsfw);
  const [showNsfwBusy, setShowNsfwBusy] = useState(false);
  const showNsfwLock = useRef(false);
  // The deletion countdown: null until the status answers (the section
  // stays out of the layout while unknown, so a pending holder never sees
  // a "delete" button flash before the banner).
  const [deletionStatus, setDeletionStatus] = useState<AccountDeletionStatus | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteState, setDeleteState] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<'requested' | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelState, setCancelState] = useState<'withdrawn' | string | null>(null);

  const toggleShowNsfw = async (next: boolean) => {
    if (showNsfwLock.current) return;
    showNsfwLock.current = true;
    const previous = showNsfw;
    setShowNsfw(next);
    setShowNsfwBusy(true);
    try {
      const response = await fetch('/api/account/profile/', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ showNsfw: next }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
      } | null;
      if (!response.ok || json?.ok !== true) {
        setShowNsfw(previous);
        toastApiError(json?.code, locale);
      }
    } catch {
      setShowNsfw(previous);
      toastApiError(null, locale);
    } finally {
      showNsfwLock.current = false;
      setShowNsfwBusy(false);
    }
  };

  const errorText = (state: 'idle' | 'saved' | string | null): string | null => {
    if (!state || state === 'idle' || state === 'saved') return null;
    return apiErrorCopy(state, locale);
  };

  const profileError = errorText(profileState);

  const applyStatus = (payload: {
    pending?: unknown;
    requestedAt?: unknown;
    effectiveAt?: unknown;
  }) => {
    setDeletionStatus({
      pending: payload.pending === true,
      requestedAt: typeof payload.requestedAt === 'string' ? payload.requestedAt : null,
      effectiveAt: typeof payload.effectiveAt === 'string' ? payload.effectiveAt : null,
    });
  };

  // The countdown outlives the panel (a cron owns the execution), so the
  // section re-reads the status on every mount instead of caching it.
  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch('/api/account/deletion/');
        const json = (await response.json().catch(() => null)) as {
          ok?: boolean;
          pending?: unknown;
          requestedAt?: unknown;
          effectiveAt?: unknown;
        } | null;
        if (json?.ok) applyStatus(json);
      } catch {
        // Status unknown: the section stays hidden, nothing else degrades.
      }
    };
    void load();
  }, []);

  const submitDeletion = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setDeleteBusy(true);
    setDeleteState(null);
    try {
      const response = await fetch('/api/account/deletion/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: String(data.get('currentPassword') ?? '') }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        pending?: unknown;
        requestedAt?: unknown;
        effectiveAt?: unknown;
      } | null;
      if (json?.ok) {
        applyStatus(json);
        setDeleteOpen(false);
        setPendingNotice('requested');
      } else {
        setDeleteState(json?.code ?? 'generic');
      }
    } catch {
      setDeleteState('generic');
    } finally {
      setDeleteBusy(false);
    }
  };

  const withdrawDeletion = async () => {
    setCancelBusy(true);
    setCancelState(null);
    try {
      const response = await fetch('/api/account/deletion/', { method: 'DELETE' });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        pending?: unknown;
        requestedAt?: unknown;
        effectiveAt?: unknown;
      } | null;
      if (json?.ok) {
        applyStatus(json);
        setPendingNotice(null);
        setCancelState('withdrawn');
      } else {
        setCancelState(json?.code ?? 'generic');
      }
    } catch {
      setCancelState('generic');
    } finally {
      setCancelBusy(false);
    }
  };

  // The execution date renders in the locale's own calendar form; the
  // countdown counts whole calendar days left before it.
  const deletionDate =
    deletionStatus?.effectiveAt !== undefined && deletionStatus?.effectiveAt !== null
      ? new Date(deletionStatus.effectiveAt).toLocaleDateString(locale.replace('_', '-'), {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : '';
  const daysLeft =
    deletionStatus?.effectiveAt != null
      ? Math.max(0, Math.ceil((Date.parse(deletionStatus.effectiveAt) - Date.now()) / 86_400_000))
      : 0;

  const submitProfile = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProfileBusy(true);
    setProfileState(null);
    try {
      const response = await fetch('/api/account/profile/', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: String(data.get('nickname') ?? ''),
          description: String(data.get('description') ?? ''),
          url: String(data.get('url') ?? ''),
          locale: String(data.get('locale') ?? ''),
        }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
      } | null;
      if (json?.ok) {
        setProfileState('saved');
      } else {
        setProfileState(json?.code ?? 'generic');
      }
    } catch {
      setProfileState('generic');
    } finally {
      setProfileBusy(false);
    }
  };

  const emailChanged = email !== savedEmail;
  const wantsPassword = password !== '' || passwordConfirm !== '';
  const nothingToSave = !emailChanged && !wantsPassword;

  const submitAccount = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (nothingToSave) return;
    const data = new FormData(event.currentTarget);
    const nextEmail = String(data.get('email') ?? '');
    const sharedCurrentPassword = String(data.get('currentPassword') ?? '');
    setAccountBusy(true);
    setAccountState(null);
    try {
      // Auto-routing: a changed email PATCHes the profile (the shared
      // current password re-authenticates it); filled password fields POST
      // the password change with the same shared secret.
      if (emailChanged) {
        const response = await fetch('/api/account/profile/', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: nextEmail, currentPassword: sharedCurrentPassword }),
        });
        const json = (await response.json().catch(() => null)) as {
          ok?: boolean;
          code?: string;
        } | null;
        if (!json?.ok) {
          setAccountState(json?.code ?? 'generic');
          return;
        }
        setSavedEmail(nextEmail);
        setEmail(nextEmail);
      }
      if (wantsPassword) {
        const response = await fetch('/api/account/password/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentPassword: sharedCurrentPassword,
            password,
            passwordConfirm,
          }),
        });
        const json = (await response.json().catch(() => null)) as {
          ok?: boolean;
          code?: string;
        } | null;
        if (json?.ok) {
          // Every token is revoked upstream: sign out locally and start over.
          await fetch('/api/auth/logout/', { method: 'POST' }).catch(() => {});
          window.location.href = '/';
          return;
        }
        setAccountState(json?.code ?? 'generic');
        return;
      }
      setAccountState('saved');
    } catch {
      setAccountState('generic');
    } finally {
      setAccountBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-surface">
      <section className="border-b border-border p-6">
        <h3 className="text-sm font-semibold tracking-wide text-foreground">{copy.avatarTitle}</h3>
        <div className="mt-3 flex items-center gap-4">
          <Avatar url={avatarUrl} name={user.nickname} className="size-16 text-xl font-semibold" />
          <Button variant="outline" size="sm" onClick={() => setDialogOpen(true)}>
            {copy.changeAvatar}
          </Button>
        </div>
        <AvatarDialog
          avatarUrl={avatarUrl}
          nickname={user.nickname}
          locale={locale}
          copy={{
            avatarTitle: copy.avatarTitle,
            changeAvatar: copy.changeAvatar,
            removeAvatar: copy.removeAvatar,
            avatarRemoveConfirm: copy.avatarRemoveConfirm,
            cancel: copy.cancel,
            save: copy.save,
            authFailed: copy.authFailed,
          }}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onChanged={(url) => setAvatarUrl(url)}
        />
      </section>

      <section className="border-b border-border p-6">
        <h3 className="text-sm font-semibold tracking-wide text-foreground">{copy.profileTitle}</h3>
        <form onSubmit={(event) => void submitProfile(event)} className="mt-3 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="st-nickname">{copy.nicknameLabel}</FieldLabel>
              <Input
                id="st-nickname"
                name="nickname"
                defaultValue={user.nickname}
                required
                maxLength={50}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="st-locale">{copy.localeLabel}</FieldLabel>
              {/* Members without an explicit choice carry locale:"" — show
                  the language they are actually served (the page locale). */}
              <Select name="locale" defaultValue={user.locale || locale}>
                <SelectTrigger id="st-locale" className="w-full bg-surface">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {localeOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="st-description">{copy.descriptionLabel}</FieldLabel>
              <Textarea
                id="st-description"
                name="description"
                defaultValue={user.description}
                rows={3}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="st-url">{copy.urlLabel}</FieldLabel>
              <Input
                id="st-url"
                name="url"
                type="url"
                defaultValue={user.url}
                placeholder="https://"
              />
            </Field>
            <Field>
              <div className="flex items-center justify-between gap-3">
                <FieldLabel htmlFor="st-show-nsfw">{copy.alwaysShowNsfw}</FieldLabel>
                <Switch
                  id="st-show-nsfw"
                  checked={showNsfw}
                  disabled={showNsfwBusy}
                  onCheckedChange={(next) => void toggleShowNsfw(next)}
                />
              </div>
              <p className="text-xs text-body-muted">{copy.alwaysShowNsfwHint}</p>
              {showNsfwBusy && <Spinner label={t(locale).common.saving} />}
            </Field>
          </div>
          {profileError && (
            <p role="alert" className="text-sm text-error">
              {profileError}
            </p>
          )}
          {profileState === 'saved' && (
            <p role="status" className="text-sm text-foreground">
              {copy.saved}
            </p>
          )}
          <Button
            type="submit"
            size="touch"
            disabled={profileBusy}
            className="w-full sm:w-auto sm:self-end"
          >
            {profileBusy && (
              <LoaderCircleIcon
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden="true"
              />
            )}
            {copy.save}
          </Button>
        </form>
      </section>

      <section className="border-b border-border p-6">
        <h3 className="text-sm font-semibold tracking-wide text-foreground">{copy.accountTitle}</h3>
        <p className="mt-1 text-xs text-body-muted">
          {copy.lastLoginLabel} · {user.lastLoginAt || '—'}
        </p>
        <form onSubmit={(event) => void submitAccount(event)} className="mt-3 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="st-email">{copy.emailLabel}</FieldLabel>
              <Input
                id="st-email"
                name="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="st-current-password">{copy.currentPasswordLabel}</FieldLabel>
              <Input
                id="st-current-password"
                name="currentPassword"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                autoComplete="current-password"
              />
              <p className="text-xs text-body-muted">{copy.currentPasswordHint}</p>
            </Field>
            <Field>
              <FieldLabel htmlFor="st-password-new">{copy.newPasswordLabel}</FieldLabel>
              <Input
                id="st-password-new"
                name="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                autoComplete="new-password"
              />
              <p className="text-xs text-body-muted">{copy.newPasswordHint}</p>
            </Field>
            <Field>
              <FieldLabel htmlFor="st-password-confirm">{copy.passwordConfirmLabel}</FieldLabel>
              <Input
                id="st-password-confirm"
                name="passwordConfirm"
                type="password"
                value={passwordConfirm}
                onChange={(event) => setPasswordConfirm(event.target.value)}
                minLength={8}
                autoComplete="new-password"
              />
            </Field>
          </div>
          {accountState && accountState !== 'saved' && (
            <p role="alert" className="text-sm text-error">
              {errorText(accountState)}
            </p>
          )}
          {accountState === 'saved' && (
            <p role="status" className="text-sm text-foreground">
              {copy.saved}
            </p>
          )}
          <Button
            type="submit"
            size="touch"
            disabled={accountBusy || nothingToSave}
            className="w-full sm:w-auto sm:self-end"
          >
            {accountBusy && (
              <LoaderCircleIcon
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden="true"
              />
            )}
            {copy.save}
          </Button>
        </form>
      </section>

      {deletionStatus !== null && (
        <section className="p-6">
          <h3 className="text-sm font-semibold tracking-wide text-foreground">
            {copy.dangerTitle}
          </h3>
          {deletionStatus.pending ? (
            <div className="mt-3 rounded-lg border border-error/40 bg-error/5 p-4">
              <p className="text-sm font-semibold text-error">{copy.deletionPendingTitle}</p>
              <p className="mt-1 text-sm text-foreground">
                {copy.deletionPendingHint(deletionDate)}
              </p>
              <p className="mt-1 text-xs text-body-muted">{copy.deletionDaysLeft(daysLeft)}</p>
              {cancelState && cancelState !== 'withdrawn' && (
                <p role="alert" className="mt-2 text-sm text-error">
                  {apiErrorCopy(cancelState, locale)}
                </p>
              )}
              {cancelState === 'withdrawn' ? (
                <p role="status" className="mt-2 text-sm text-foreground">
                  {copy.deletionWithdrawn}
                </p>
              ) : (
                <>
                  <p className="mt-2 text-xs text-body-muted">{copy.deletionWithdrawHint}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={cancelBusy}
                    className="mt-3"
                    onClick={() => void withdrawDeletion()}
                  >
                    {copy.deletionWithdraw}
                  </Button>
                </>
              )}
              {pendingNotice === 'requested' && (
                <p role="status" className="mt-2 text-xs text-body-muted">
                  {copy.deletionRequested}
                </p>
              )}
            </div>
          ) : (
            <>
              <p className="mt-3 text-sm text-body-muted">{copy.dangerDescription}</p>
              <Button
                variant="destructive"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setDeleteState(null);
                  setDeleteOpen(true);
                }}
              >
                {copy.dangerTitle}
              </Button>
            </>
          )}
        </section>
      )}

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setDeleteState(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.dangerTitle}</AlertDialogTitle>
            <AlertDialogDescription>{copy.deletionDialogDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <form onSubmit={(event) => void submitDeletion(event)} className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="st-delete-password">{copy.currentPasswordLabel}</FieldLabel>
              <Input
                id="st-delete-password"
                name="currentPassword"
                type="password"
                required
                autoComplete="current-password"
              />
            </Field>
            {deleteState && (
              <p role="alert" className="text-sm text-error">
                {apiErrorCopy(deleteState, locale)}
              </p>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel size="touch" disabled={deleteBusy}>
                {copy.cancel}
              </AlertDialogCancel>
              <Button type="submit" size="touch" variant="destructive" disabled={deleteBusy}>
                {deleteBusy && (
                  <LoaderCircleIcon
                    data-icon="inline-start"
                    className="animate-spin"
                    aria-hidden="true"
                  />
                )}
                {copy.deletionConfirm}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
