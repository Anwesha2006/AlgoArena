'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Flag, X } from 'lucide-react';
import { live, type Match } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Brand, errorText, Modal } from './UI';
import Lobby from './Lobby';
import Duel from './Duel';
import Result from './Result';
import { cleanDrafts } from './drafts';
import s from './Arena.module.css';

type Route = 'lobby' | 'duel' | 'result';
export type RoomProps = {
  match: Match;
  online: boolean;
  now: number;
  sync: () => void;
  action: (name: string, body?: unknown) => Promise<void>;
  pending: boolean;
  report: () => void;
};

function routeFor(status: Match['status']): Route {
  if (status === 'lobby') return 'lobby';
  if (status === 'active' || status === 'finalizing') return 'duel';
  return 'result';
}

const accessErrors = new Set([
  'Account suspended.',
  'Session required.',
  'Guest session expired.',
  'Invalid or expired session.',
  'Only seated players can open this match.',
]);

function Report({ id, close }: { id: string; close: () => void }) {
  const { api } = useSession();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  return (
    <Modal title="Report a match" close={close}>
      {done ? (
        <p role="status">Report received. A moderator can review this match.</p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setPending(true);
            try {
              await api('/matches/' + id + '/report', Object.fromEntries(data));
              setDone(true);
            } catch (err) {
              setError(errorText(err));
            } finally {
              setPending(false);
            }
          }}
        >
          <p>Your opponent cannot see your report. Reporting won’t pause an active duel.</p>
          <label>
            Reason
            <select name="category" required className={s.select}>
              <option value="technical">Technical issue</option>
              <option value="abuse">Abuse</option>
              <option value="cheating">Suspected unfair play</option>
            </select>
          </label>
          <label>
            Details (optional)
            <textarea
              name="details"
              className={s.textarea}
              maxLength={500}
              placeholder="What happened? Omit private information."
            />
          </label>
          {error && (
            <div role="alert" className={s.error}>
              {error}
            </div>
          )}
          <div className={s.actions}>
            <button className={s.secondary} type="button" onClick={close}>
              Cancel
            </button>
            <button className={s.primary} disabled={pending}>
              <Flag size={15} /> {pending ? 'Sending…' : 'Send report'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function Room({ id, route }: { id: string; route: Route }) {
  const { me } = useSession();
  return <RoomSession key={route + '/' + id + '/' + me?.id} route={route} id={id} />;
}

function RoomSession({ id, route }: { id: string; route: Route }) {
  const { api, getToken, me, ready, reload, error: sessionError } = useSession();
  const router = useRouter();
  const [clock, setClock] = useState<{ match: Match; offset: number } | null>(null);
  const [ticks, setTicks] = useState(0);
  const [connected, setConnected] = useState(false);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [reporting, setReporting] = useState(false);
  const userId = me?.id;
  const match = !accessErrors.has(failed) && clock?.match.meId === userId ? clock?.match : undefined;
  const matchId = match?.id;
  const path = '/' + route + '/' + encodeURIComponent(id);

  useEffect(() => {
    if (match) cleanDrafts(match);
  }, [match]);

  const receive = useCallback(
    (data: Match) => {
      if (data.meId !== userId) {
        void reload();
        return;
      }
      const stamp = performance.now();
      setTicks(stamp);
      setClock((prev) => {
        if (
          prev &&
          prev.match.id === data.id &&
          prev.match.meId === data.meId &&
          (data.version < prev.match.version ||
            (prev.match.version === data.version &&
              Date.parse(data.serverTime) < Date.parse(prev.match.serverTime)))
        )
          return prev;
        return { match: data, offset: Date.parse(data.serverTime) - stamp };
      });
      setFailed('');
    },
    [userId, reload],
  );

  useEffect(() => {
    if (me?.guest) {
      const changed = (event: StorageEvent) => {
        if (event.key === 'arena.visitor' || event.key === null) void reload();
      };
      window.addEventListener('storage', changed);
      return () => window.removeEventListener('storage', changed);
    }
  }, [me?.guest, reload]);

  useEffect(() => {
    if (!ready || sessionError) return;
    if (!userId) {
      router.replace('/login?next=' + encodeURIComponent(path));
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new Error('Invalid match link.');
        const data =
          route === 'lobby' ? await api<Match>('/join', { invite: id }) : await api<Match>('/matches/' + id);
        if (active) receive(data);
      } catch (e) {
        if (active) setFailed(errorText(e));
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, id, route, path, router, receive, retry, ready, sessionError, userId]);

  const next = match ? routeFor(match.status) : route;
  const requeued =
    route === 'lobby' &&
    match?.status === 'cancelled' &&
    !match.startAt &&
    (match.mode === 'ranked' || match.mode === 'casual') &&
    (match.host.id === userId ? match.host.ready : match.guest?.ready);
  useEffect(() => {
    if (!matchId || leaving) return;
    if (requeued) router.replace('/play');
    else if (next !== route || (route === 'lobby' && id !== matchId)) {
      router.replace('/' + next + '/' + matchId);
    }
  }, [route, id, next, matchId, router, requeued, leaving]);

  const sync = useCallback(async () => {
    if (!matchId) return;
    try {
      receive(await api<Match>('/matches/' + matchId));
    } catch (e) {
      setFailed(errorText(e));
    }
  }, [api, matchId, receive]);

  useEffect(() => {
    if (!matchId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = live(
      matchId,
      getToken,
      () => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = undefined;
          void sync();
        }, 40);
      },
      setConnected,
    );
    return () => {
      clearTimeout(timer);
      close();
    };
  }, [matchId, sync, getToken]);

  useEffect(() => {
    if (!matchId) return;
    const pulse = setInterval(() => setTicks(performance.now()), 250);
    const timer = setInterval(sync, connected && !failed ? 10000 : 2500);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    return () => {
      clearInterval(timer);
      clearInterval(pulse);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
    };
  }, [matchId, sync, connected, failed]);

  async function action(name: string, body: unknown = {}) {
    if (pending || !matchId) return;
    if (name === 'leave') setLeaving(true);
    setError('');
    setPending(true);
    try {
      const data = await api<Match>('/matches/' + matchId + '/' + name, body);
      if (name === 'leave') router.replace('/play');
      else receive(data);
    } catch (e) {
      setLeaving(false);
      setError(errorText(e));
      void sync();
    } finally {
      setPending(false);
    }
  }

  if (!match || !clock || route !== next) {
    const issue = sessionError || failed;
    return (
      <main className={s.frame}>
        <header className={s.bar}>
          <Brand />
        </header>
        <section className={s.center}>
          <div>
            <h1>{issue ? 'Can’t open this room' : 'Connecting…'}</h1>
            {issue && (
              <>
                <p role="alert" className={s.soft}>
                  {issue}
                </p>
                <div className={s.actions}>
                  <Link className={s.secondary} href="/play">
                    <ArrowLeft size={16} /> Back to play
                  </Link>
                  <button
                    className={s.primary}
                    onClick={() => {
                      if (sessionError || accessErrors.has(failed)) window.location.reload();
                      else {
                        setFailed('');
                        setRetry((count) => count + 1);
                      }
                    }}
                  >
                    Try again
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </main>
    );
  }
  const props = {
    match,
    online: connected && !failed,
    now: ticks + clock.offset,
    pending,
    sync,
    action,
    report: () => setReporting(true),
  };
  return (
    <main className={s.frame}>
      {route === 'lobby' ? (
        <Lobby {...props} />
      ) : route === 'duel' ? (
        <Duel {...props} />
      ) : (
        <Result {...props} />
      )}
      {reporting && <Report id={match.id} close={() => setReporting(false)} />}
      {(error || failed) && (
        <div role="alert" className={s.toast}>
          {error || failed}
          <button
            className={s.icon}
            aria-label="Dismiss"
            onClick={() => {
              setError('');
              setFailed('');
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </main>
  );
}
