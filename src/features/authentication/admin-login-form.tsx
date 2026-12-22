'use client';

import {
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { getClientAuth } from '@/lib/firebase/client';
import type { Dictionary } from '@/lib/i18n';
import { authErrorKey } from './firebase-errors';

type Labels = Dictionary['admin']['login'];
type ErrorKey = keyof Labels['errors'];

/**
 * Staff sign-in. Firebase authenticates the person in the browser; the resulting ID token is exchanged on the server for a
 * short-lived HttpOnly session cookie (only for an active staff member), after which the browser-side Firebase session is dropped —
 * the server cookie is the only credential the admin panel uses.
 */
export function AdminLoginForm({
  labels,
  next,
  notice,
}: {
  labels: Labels;
  next: string;
  notice: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<null | 'password' | 'google'>(null);
  const [error, setError] = useState<ErrorKey | null>(null);

  async function exchange(user: User): Promise<void> {
    const client = getClientAuth();
    const idToken = await user.getIdToken(true);
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken, kind: 'admin' }),
    });
    if (client.ok) await signOut(client.auth).catch(() => undefined);
    if (res.ok) {
      router.replace(next);
      router.refresh();
      return;
    }
    setError(
      res.status === 403
        ? 'notStaff'
        : res.status === 429
          ? 'tooMany'
          : res.status === 503
            ? 'notConfigured'
            : 'sessionFailed',
    );
  }

  async function run(kind: 'password' | 'google', signIn: () => Promise<User>) {
    setError(null);
    setBusy(kind);
    try {
      await exchange(await signIn());
    } catch (e) {
      const key = authErrorKey(e);
      setError(key === 'cancelled' ? null : key);
    } finally {
      setBusy(null);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const client = getClientAuth();
    if (!client.ok) return setError('notConfigured');
    void run(
      'password',
      async () => (await signInWithEmailAndPassword(client.auth, email.trim(), password)).user,
    );
  }

  function onGoogle() {
    const client = getClientAuth();
    if (!client.ok) return setError('notConfigured');
    void run(
      'google',
      async () => (await signInWithPopup(client.auth, new GoogleAuthProvider())).user,
    );
  }

  const disabled = busy !== null;
  return (
    <div className="space-y-5">
      {notice ? <Alert tone="warning">{notice}</Alert> : null}
      {error ? <Alert tone="danger">{labels.errors[error]}</Alert> : null}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field id="email" label={labels.email}>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={disabled}
          />
        </Field>
        <Field id="password" label={labels.password}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={disabled}
          />
        </Field>
        <Button
          type="submit"
          className="w-full"
          loading={busy === 'password'}
          disabled={disabled || email.trim() === '' || password === ''}
        >
          {busy === 'password' ? labels.signingIn : labels.signIn}
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-ink-3" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        {labels.orContinue}
        <span className="h-px flex-1 bg-border" />
      </div>

      <Button
        variant="secondary"
        className="w-full"
        loading={busy === 'google'}
        disabled={disabled}
        onClick={onGoogle}
      >
        {labels.google}
      </Button>
    </div>
  );
}
