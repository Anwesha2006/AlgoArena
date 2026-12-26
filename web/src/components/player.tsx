'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { type Profile, useSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
export function Player({ user, link = true }: { user: Profile; link?: boolean }) {
  const label = (
    <>
      <span className="avatar">{user.name[0]}</span>
      <span>
        {user.name}
        <small className="muted block">@{user.username}</small>
      </span>
    </>
  );
  return link ? (
    <Link className="row" href={'/profile/' + user.username}>
      {label}
    </Link>
  ) : (
    <span className="row">{label}</span>
  );
}
export function useData<T>(path: string, refresh = 0, enabled = true) {
  const { api, ready } = useSession();
  const [value, set] = useState<T>(),
    [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const data = await api<T>(path);
      set(data);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connection failed.');
    }
  }, [api, path]);
  useEffect(() => {
    if (ready && enabled) {
      const timer = setTimeout(load, 0);
      const interval = refresh ? setInterval(load, refresh) : undefined;
      return () => {
        clearTimeout(timer);
        clearInterval(interval);
      };
    }
  }, [load, ready, refresh, enabled]);
  return { value, error, load };
}
export function Gate({ account = false, children }: { account?: boolean; children: React.ReactNode }) {
  const { ready, me, error } = useSession();
  if (!ready)
    return (
      <main className="shell page" role="status">
        Connecting…
      </main>
    );
  if (!me || (account && !me.verified))
    return (
      <main className="smallpage">
        <h1>Player access</h1>
        <p className="muted">{error || 'Sign in with a verified account to use this feature.'}</p>
        <div className="actions">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Link href="/play" className="textlink">
            Back to play
          </Link>
        </div>
      </main>
    );
  return children;
}
export function Loading({ error }: { error: string }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : (
    <p role="status" className="muted">
      Loading…
    </p>
  );
}
