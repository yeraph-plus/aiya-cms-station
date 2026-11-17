import { useId, useRef, useState } from 'react';

import { LoaderCircleIcon, LogInIcon, UserPlusIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { flashToast } from '@/lib/feedback';
import { t, LOCALE_OPTIONS } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n/locale';
import type { AuthMode, AuthResponse, UserCenterCopy } from './types';

/**
 * Login / sign-up dialogs on top of the shadcn Dialog, composed like the
 * login-01 / signup-01 blocks (Field + Input + Button) minus the page card.
 * The form posts to the same-origin auth proxies and answers with
 * front-end-owned copy only; success reloads so the SSR shell picks up the
 * fresh session cookie. Sign-up carries the interface language so the
 * viewer's first render resolves to their own locale.
 */
export function AuthDialog({
  mode,
  onModeChange,
  onOpenChange,
  copy,
  registrationOpen,
  locale,
}: {
  mode: AuthMode | null;
  onModeChange: (mode: AuthMode) => void;
  onOpenChange: (open: boolean) => void;
  copy: UserCenterCopy;
  registrationOpen: boolean;
  locale: Locale;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const [remember, setRemember] = useState(false);
  const submitting = useRef(false);
  const attempt = useRef(0);

  const switchMode = (next: AuthMode) => {
    if (submitting.current) return;
    attempt.current += 1;
    setError(null);
    onModeChange(next);
  };

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === null || submitting.current) return;
    submitting.current = true;
    const currentAttempt = ++attempt.current;
    const data = new FormData(event.currentTarget);
    const payload =
      mode === 'login'
        ? {
            email: String(data.get('email') ?? ''),
            password: String(data.get('password') ?? ''),
            remember: data.get('remember') === 'on',
          }
        : {
            nickname: String(data.get('nickname') ?? ''),
            email: String(data.get('email') ?? ''),
            password: String(data.get('password') ?? ''),
            passwordConfirm: String(data.get('passwordConfirm') ?? ''),
            locale: String(data.get('locale') ?? '') || undefined,
          };
    setError(null);
    setBusy(true);
    let navigating = false;
    try {
      const response = await fetch(mode === 'login' ? '/api/auth/login/' : '/api/auth/register/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await response.json().catch(() => null)) as AuthResponse | null;
      if (response.ok && json?.ok) {
        // Success feedback outlives the reload via the flash handoff; the
        // fresh page's SSR shell also picks up the session cookie.
        flashToast({
          kind: 'success',
          message: mode === 'register' ? copy.registerSuccess : copy.loginSuccess,
        });
        window.location.reload();
        navigating = true;
        return;
      }
      const message = json?.message || copy.authFailed;
      if (currentAttempt === attempt.current) setError(message);
    } catch {
      if (currentAttempt === attempt.current) setError(copy.authFailed);
    } finally {
      if (!navigating) {
        submitting.current = false;
        setBusy(false);
      }
    }
  };

  return (
    <Dialog
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open) {
          attempt.current += 1;
          setError(null);
          onOpenChange(false);
        }
      }}
    >
      <DialogContent
        closeLabel={t(locale).shell.close}
        className="w-dialog-sm gap-5 sm:max-w-dialog-sm"
      >
        {/* text-left: the part centers its header below the sm breakpoint;
            the auth dialog reads left-aligned at every width. */}
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2">
            {mode === 'register' ? (
              <UserPlusIcon className="size-4 text-primary" />
            ) : (
              <LogInIcon className="size-4 text-primary" />
            )}
            {mode === 'register' ? copy.register : copy.login}
          </DialogTitle>
          <DialogDescription>{copy.welcome}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {/* key resets the fields when switching modes inside the open dialog */}
          <form
            key={mode ?? 'login'}
            onSubmit={submit}
            aria-busy={busy}
            className="flex flex-col gap-5"
          >
            <fieldset disabled={busy} className="min-w-0">
              <FieldGroup className="gap-4">
                {mode === 'register' && (
                  <Field>
                    <FieldLabel htmlFor={`${formId}-nickname`}>{copy.nicknameLabel}</FieldLabel>
                    <Input
                      id={`${formId}-nickname`}
                      name="nickname"
                      required
                      maxLength={50}
                      autoComplete="nickname"
                    />
                  </Field>
                )}
                {mode === 'register' && (
                  <Field>
                    <FieldLabel htmlFor={`${formId}-locale`}>{copy.localeLabel}</FieldLabel>
                    <Select name="locale" defaultValue={locale}>
                      <SelectTrigger id={`${formId}-locale`} className="w-full bg-surface">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {LOCALE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                <Field>
                  <FieldLabel htmlFor={`${formId}-email`}>{copy.emailLabel}</FieldLabel>
                  <Input
                    id={`${formId}-email`}
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${formId}-password`}>{copy.passwordLabel}</FieldLabel>
                  <Input
                    id={`${formId}-password`}
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  />
                </Field>
                {mode === 'register' && (
                  <Field>
                    <FieldLabel htmlFor={`${formId}-password-confirm`}>
                      {copy.passwordConfirmLabel}
                    </FieldLabel>
                    <Input
                      id={`${formId}-password-confirm`}
                      name="passwordConfirm"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                    />
                  </Field>
                )}
                {mode === 'login' && (
                  <div className="text-right">
                    <a
                      href="/reset-password/"
                      className="text-sm underline-offset-4 text-body-muted hover:text-foreground hover:underline"
                    >
                      {copy.forgotPassword}
                    </a>
                  </div>
                )}
                {mode === 'login' && (
                  <label className="flex items-center gap-2 text-sm text-body-muted">
                    <input type="hidden" name="remember" value={remember ? 'on' : 'off'} />
                    <Checkbox
                      checked={remember}
                      onCheckedChange={(checked) => setRemember(checked === true)}
                    />
                    {copy.remember}
                  </label>
                )}
                {error !== null && (
                  <p role="alert" className="text-sm text-error">
                    {error}
                  </p>
                )}
                <Button type="submit" size="touch" disabled={busy}>
                  {busy ? (
                    <LoaderCircleIcon
                      data-icon="inline-start"
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : mode === 'register' ? (
                    <UserPlusIcon data-icon="inline-start" aria-hidden="true" />
                  ) : (
                    <LogInIcon data-icon="inline-start" aria-hidden="true" />
                  )}
                  {mode === 'register' ? copy.register : copy.login}
                </Button>
              </FieldGroup>
            </fieldset>
            {mode === 'login' && registrationOpen && (
              <p className="text-center text-sm text-body-muted">
                {copy.switchToRegisterHint}{' '}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => switchMode('register')}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {copy.register}
                </button>
              </p>
            )}
            {mode === 'register' && (
              <p className="text-center text-sm text-body-muted">
                {copy.switchToLoginHint}{' '}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => switchMode('login')}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {copy.login}
                </button>
              </p>
            )}
          </form>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
