'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Plus,
  RefreshCw,
  Trophy,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSession, type Profile, type User } from '@/lib/session';
import type { Match } from '@/lib/api';
import styles from './events.module.css';

type Standing = Profile & { played: number; points: number };
type Fixture = {
  hostId: string;
  guestId: string;
  winnerId: string | null;
  status: Match['status'];
  id: string | null;
};
type Tournament = {
  id: string;
  title: string;
  difficulty: Match['difficulty'];
  status: 'open' | 'running' | 'finished';
  standings: Standing[];
  fixtures: Fixture[];
};
type Action =
  | { action: 'create'; title: string; difficulty: string }
  | { action: 'enter' | 'withdraw' | 'start'; id: string };
type Act = (args: Action) => Promise<void>;
type Controls = { me: User | null; busy: boolean; act: Act };
type Filter = 'all' | Tournament['status'] | 'mine';

const filters: Record<Filter, string> = {
  all: 'All',
  open: 'Registration',
  running: 'In play',
  finished: 'Finished',
  mine: 'My events',
};
const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not load tournaments.');
const entered = (t: Tournament, id?: string) => t.standings.some((p) => p.id === id);

function Status({ event }: { event: Tournament }) {
  return (
    <span className={styles.status} data-state={event.status}>
      {event.status === 'open' ? (event.standings.length === 8 ? 'Full' : 'Open') : filters[event.status]}
    </span>
  );
}

function Rules() {
  return (
    <aside className={styles.rules}>
      <h2>How it works</h2>
      <p>Join with a verified account. An organizer starts the tournament once 2–8 players have entered.</p>
      <p>
        Play everyone once in a 15-minute duel. You have 24 hours from the tournament start to begin each
        duel.
      </p>
      <dl className={styles.scoring}>
        <div>
          <dt>Win</dt>
          <dd>3 pts</dd>
        </div>
        <div>
          <dt>Draw</dt>
          <dd>1 pt</dd>
        </div>
        <div>
          <dt>Loss</dt>
          <dd>0 pts</dd>
        </div>
      </dl>
      <p>Cancelled matches award no points. Players with equal points share a place.</p>
    </aside>
  );
}

function CreateEvent({ busy, act }: Pick<Controls, 'busy' | 'act'>) {
  const [open, setOpen] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void act({
      action: 'create',
      title: String(form.get('title')).trim(),
      difficulty: String(form.get('difficulty')),
    });
  }
  if (!open)
    return (
      <Button onClick={() => setOpen(true)}>
        <Plus />
        New tournament
      </Button>
    );
  return (
    <form onSubmit={submit} className={styles.form}>
      <label>
        Event name
        <input
          required
          name="title"
          minLength={3}
          maxLength={72}
          pattern=".*\S.*\S.*\S.*"
          title="Use at least three non-space characters."
        />
      </label>
      <label>
        Difficulty
        <select name="difficulty">
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
        </select>
      </label>
      <div className={styles.actions}>
        <Button disabled={busy}>{busy ? 'Creating…' : 'Open registration'}</Button>
        <Button
          type="button"
          disabled={busy}
          variant="ghost"
          size="icon"
          aria-label="Cancel creation"
          onClick={() => setOpen(false)}
        >
          <X />
        </Button>
      </div>
    </form>
  );
}

function Directory({ events, me }: { events: Tournament[]; me: User | null }) {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = events.filter(
    (t) => filter === 'all' || t.status === filter || (filter === 'mine' && entered(t, me?.id)),
  );
  return (
    <section aria-label="Tournament directory" className={styles.main}>
      <div className={styles.filters} role="group" aria-label="Filter tournaments">
        {(Object.keys(filters) as Filter[])
          .filter((f) => f !== 'mine' || me?.verified)
          .map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {filters[f]}
            </button>
          ))}
      </div>
      {shown.map((t) => (
        <Link href={'/events/' + t.id} className={styles.row} key={t.id}>
          <Status event={t} />
          <div className={styles.eventTitle}>
            <h2>{t.title}</h2>
            <div className={styles.metadata}>
              <span>{t.difficulty}</span>
              <span>
                {t.standings.length}
                {t.status === 'open' ? ' / 8' : ''} players
              </span>
              {entered(t, me?.id) && (
                <span className={styles.joined}>
                  <Check size={14} />
                  Entered
                </span>
              )}
            </div>
          </div>
          <ChevronRight size={19} aria-hidden />
        </Link>
      ))}
      {!shown.length && (
        <div className={styles.empty}>
          <Trophy aria-hidden size={30} strokeWidth={1.5} />
          <h2>
            {!events.length
              ? 'No tournaments scheduled'
              : filter === 'mine'
                ? 'You haven’t entered a tournament yet'
                : 'No events in this view'}
          </h2>
          {events.length ? (
            <Button variant="outline" onClick={() => setFilter('all')}>
              Show all tournaments
            </Button>
          ) : (
            <>
              <p>New events will appear here when registration opens.</p>
              <Button variant="outline" asChild>
                <Link href="/play">
                  Play a duel <ArrowRight />
                </Link>
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Registration({ event, me, busy, act }: Controls & { event: Tournament }) {
  const [confirm, setConfirm] = useState<'withdraw' | 'start' | null>(null);
  if (event.status !== 'open') return null;
  if (!me || me.guest)
    return (
      <Button asChild>
        <Link href="/login?next=/events">
          Sign in to enter <ArrowRight />
        </Link>
      </Button>
    );
  if (!me.verified) return <p>Verify your account to enter.</p>;
  const joined = entered(event, me.id);
  const full = event.standings.length >= 8;
  if (confirm)
    return (
      <div className={styles.confirm}>
        <p>
          {confirm === 'start'
            ? 'Close registration and create every duel now?'
            : 'Give up your place in this tournament?'}
        </p>
        <div className={styles.actions}>
          <Button
            disabled={busy}
            onClick={async () => {
              await act({ action: confirm, id: event.id });
              setConfirm(null);
            }}
          >
            {confirm === 'start' ? 'Start tournament' : 'Confirm withdrawal'}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  return (
    <div className={styles.actions}>
      {joined ? (
        <>
          <span className={styles.joined}>
            <Check size={16} />
            Entered
          </span>
          <Button variant="outline" disabled={busy} onClick={() => setConfirm('withdraw')}>
            Withdraw
          </Button>
        </>
      ) : full ? (
        <span>All seats taken</span>
      ) : (
        <Button disabled={busy} onClick={() => act({ action: 'enter', id: event.id })}>
          {busy ? 'Entering…' : 'Enter tournament'}
          <ArrowRight />
        </Button>
      )}
      {me.admin && (
        <Button
          variant="outline"
          disabled={busy || event.standings.length < 2}
          onClick={() => setConfirm('start')}
        >
          Start tournament
        </Button>
      )}
    </div>
  );
}

function Standings({ event, uid }: { event: Tournament; uid?: string }) {
  const open = event.status === 'open';
  const players = event.standings;
  return (
    <section className={styles.standings}>
      <h2>{open ? 'Entrants' : event.status === 'finished' ? 'Final standings' : 'Standings'}</h2>
      {!players.length ? (
        <p>Registration is open. No players have entered yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {!open && <th scope="col">Rank</th>}
              <th scope="col">Player</th>
              {!open && (
                <>
                  <th scope="col">Played</th>
                  <th scope="col">Points</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {players.map((p) => {
              const rank = players.findIndex((other) => other.points === p.points) + 1;
              return (
                <tr key={p.id} data-me={p.id === uid}>
                  {!open && <td>{rank}</td>}
                  <th scope="row">
                    {p.name} {p.id === uid && <small>You</small>} <span>@{p.username}</span>
                  </th>
                  {!open && (
                    <>
                      <td>{p.played}</td>
                      <td>{p.points}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function FixtureRow({ fixture, players }: { fixture: Fixture; players: Standing[] }) {
  const { status, winnerId, hostId, guestId, id } = fixture;
  const label = (pid: string) => (
    <span className={winnerId === pid ? styles.winner : undefined}>
      {players.find((p) => p.id === pid)?.username ?? 'Unavailable'}
      {winnerId === pid && <span className="sr-only"> won</span>}
    </span>
  );
  const text = {
    lobby: 'Waiting',
    active: 'In play',
    finalizing: 'Finalizing',
    completed: winnerId ? 'Decided' : 'Draw',
    cancelled: 'Cancelled',
  }[status];
  const lobby = status === 'lobby';
  const done = status === 'completed' || status === 'cancelled';
  return (
    <li className={styles.fixture}>
      <div>
        {label(hostId)} <small>vs</small> {label(guestId)}
      </div>
      <span>{text}</span>
      {id && (
        <Button asChild size="sm" variant={lobby || !done ? 'default' : 'outline'}>
          <Link href={(lobby ? '/lobby/' : done ? '/result/' : '/duel/') + id}>
            {lobby ? 'Open lobby' : done ? 'View result' : 'Rejoin duel'} <ArrowRight />
          </Link>
        </Button>
      )}
    </li>
  );
}

function Fixtures({ event }: { event: Tournament }) {
  if (!event.fixtures.length) return null;
  const mine = event.fixtures.filter((f) => f.id);
  const other = event.fixtures.filter((f) => !f.id);
  return (
    <>
      {[mine, other].map(
        (group, i) =>
          group.length > 0 && (
            <section key={i} className={styles.schedule}>
              <h2>{i === 0 ? 'Your duels' : mine.length ? 'Other duels' : 'Fixtures'}</h2>
              <ul>
                {group.map((f) => (
                  <FixtureRow fixture={f} players={event.standings} key={f.hostId + f.guestId} />
                ))}
              </ul>
            </section>
          ),
      )}
    </>
  );
}

export default function EventsPage() {
  const { id } = useParams<{ id?: string }>();
  const router = useRouter();
  const { me, ready, api } = useSession();
  const [events, setEvents] = useState<Tournament[] | null>(null);
  const [fetchError, setFetchError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef<symbol | null>(null);
  const refresh = useCallback(async () => {
    const seq = Symbol();
    latest.current = seq;
    try {
      const list = await api<Tournament[]>(id ? '/events?id=' + encodeURIComponent(id) : '/events');
      if (seq === latest.current) {
        setEvents(list);
        setFetchError('');
      }
    } catch (error) {
      if (seq === latest.current) setFetchError(message(error));
    }
  }, [api, id]);
  useEffect(() => {
    if (!ready) return;
    const whenVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const first = window.setTimeout(refresh, 0);
    const interval = window.setInterval(whenVisible, 15000);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      latest.current = null;
      window.clearTimeout(first);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [refresh, ready, me?.id]);

  const act: Act = async (body) => {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      const response = await api<{ id: string }>('/events', body);
      if (body.action === 'create') router.push('/events/' + response.id);
      await refresh();
    } catch (error) {
      setActionError(message(error));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const current = events?.find((t) => t.id === id);
  const controls = { me, busy, act };
  return (
    <main className={styles.page}>
      {id && (
        <Link className={styles.back} href="/events">
          <ArrowLeft size={15} />
          All tournaments
        </Link>
      )}
      <header className={styles.header}>
        <div>
          {current && <Status event={current} />}
          <h1>{current?.title ?? (id ? 'Tournament' : 'Tournaments')}</h1>
          {current ? (
            <div className={styles.metadata}>
              <span>{current.difficulty}</span>
              <span>
                {current.standings.length}
                {current.status === 'open' ? ' / 8' : ''} players
              </span>
              <span>Round robin</span>
              <span>15 min</span>
            </div>
          ) : (
            !id && <p>Face every player once. Finish on top by earning the most points.</p>
          )}
        </div>
        {!id && me?.verified && me.admin && <CreateEvent busy={busy} act={act} />}
        {current && <Registration event={current} {...controls} />}
        {!id && ready && (!me || me.guest) && (
          <Button variant="outline" asChild>
            <Link href="/login?next=/events">
              Sign in to enter <ArrowRight />
            </Link>
          </Button>
        )}
      </header>
      {(fetchError || actionError) && (
        <div role="alert" className={styles.error}>
          <CircleAlert size={18} />
          <span>{actionError || fetchError}</span>
          {fetchError ? (
            <Button variant="outline" size="sm" onClick={refresh}>
              <RefreshCw />
              Retry
            </Button>
          ) : (
            <Button variant="ghost" size="icon" aria-label="Dismiss" onClick={() => setActionError('')}>
              <X />
            </Button>
          )}
        </div>
      )}
      <div className={styles.columns}>
        {!events ? (
          <div role="status">{!fetchError && 'Loading tournaments…'}</div>
        ) : !id ? (
          <Directory key={me?.id} events={events} me={me} />
        ) : current ? (
          <div className={styles.main}>
            <Fixtures event={current} />
            <Standings event={current} uid={me?.id} />
          </div>
        ) : (
          <p>Tournament not found. Check the link or return to the directory.</p>
        )}
        <Rules />
      </div>
    </main>
  );
}
