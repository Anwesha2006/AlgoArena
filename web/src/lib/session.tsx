'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ClerkProvider, useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { request } from './api';
export type Profile = {
  id: string;
  name: string;
  username: string;
  rating: number;
  games: number;
  college: string | null;
};
export type User = Profile & {
  verified: boolean;
  visible: boolean;
  admin: boolean;
  guest: boolean;
  language: 'python' | 'cpp';
};
type Session = {
  ready: boolean;
  accountAvailable: boolean;
  me: User | null;
  error: string;
  getToken: () => Promise<string>;
  api: <T>(path: string, body?: unknown, method?: string) => Promise<T>;
  guest: () => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
};
const Context = createContext<Session | null>(null);
export const useSession = () => useContext(Context)!;
export const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const guestKey = 'arena.visitor';
function State({ children, clerk }: { children: ReactNode; clerk?: ReturnType<typeof useAuth> }) {
  const [ready, setReady] = useState(false),
    [me, setMe] = useState<User | null>(null),
    [error, setError] = useState('');
  const sessionId = clerk?.sessionId;
  const token = clerk?.getToken;
  const getToken = useCallback(
    async () => (sessionId && token ? (await token()) || '' : localStorage.getItem(guestKey) || ''),
    [sessionId, token],
  );
  const api = useCallback(
    async <T,>(path: string, body?: unknown, method?: string) =>
      request<T>(path, body, await getToken(), method),
    [getToken],
  );
  const reload = useCallback(async () => {
    try {
      const value = await getToken();
      const user = value ? await request<User>('/me', undefined, value) : null;
      setMe(user);
      setError('');
    } catch (e) {
      setMe(null);
      const message = e instanceof Error ? e.message : 'Service unavailable';
      if (message === 'Guest session expired.') localStorage.removeItem(guestKey);
      setError(message);
    } finally {
      setReady(true);
    }
  }, [getToken]);
  const loaded = !clerk || clerk.isLoaded;
  const router = useRouter();
  useEffect(() => {
    // Guest sessions can resume even if the external sign-in script never loads.
    // When Clerk becomes available, reload with its authenticated session.
    const timer = setTimeout(reload, loaded ? 0 : 3000);
    return () => clearTimeout(timer);
  }, [loaded, reload]);
  const guest = async () => {
    const res = await request<{ token: string; user: User }>('/guest', {});
    localStorage.setItem(guestKey, res.token);
    setMe(res.user);
    setError('');
  };
  const logout = async () => {
    localStorage.removeItem(guestKey);
    if (clerk?.isSignedIn) await clerk.signOut();
    setMe(null);
    router.replace('/');
  };
  return (
    <Context.Provider value={{ ready, accountAvailable: !!clerk && loaded, me, error, api, getToken, guest, logout, reload }}>
      {children}
    </Context.Provider>
  );
}
function Connected({ children }: { children: ReactNode }) {
  const auth = useAuth();
  return <State clerk={auth}>{children}</State>;
}
export function SessionProvider({ children }: { children: ReactNode }) {
  return clerkKey ? (
    <ClerkProvider publishableKey={clerkKey}>
      <Connected>{children}</Connected>
    </ClerkProvider>
  ) : (
    <State>{children}</State>
  );
}
