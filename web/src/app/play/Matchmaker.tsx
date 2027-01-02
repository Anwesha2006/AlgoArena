'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Clock3, Code2 } from 'lucide-react';
import { useSession } from '@/lib/session';
import { request } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Insignia, type Mode } from '@/components/Insignia';
type Ticket = { difficulty: string; mode: Mode };
type MatchOffer = { id: string; status: string };
const modes = [
  ['private', 'Challenge a friend', 'Send a private invite link.'],
  ['casual', 'Quick match', 'Play an unrated rival.'],
  ['ranked', 'Ranked duel', 'Compete for ELO.'],
] as const;
type Setup = { initial: Mode; initialMinutes: number; initialLevel: string };
export default function Matchmaker({ initial, initialMinutes, initialLevel }: Setup) {
  const [mode, setMode] = useState(initial),
    [minutes, setMinutes] = useState(initialMinutes),
    [level, setLevel] = useState(initialLevel);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ticket, setTicket] = useState<Ticket | null>(null),
    [offer, setOffer] = useState<MatchOffer | null>(null),
    [unreachable, setUnreachable] = useState(false),
    [queueError, setQueueError] = useState(''),
    [retry, setRetry] = useState(0),
    [online, setOnline] = useState<boolean>();
  const { ready, me, api, reload, error: sessionError } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    let failures = 0;
    const check = async () => {
      try {
        const health = await request<{ judgeReady: boolean }>('/health');
        if (stopped) return;
        setOnline(health.judgeReady);
        setUnreachable(false);
      } catch {
        if (stopped) return;
        setUnreachable(true);
        timer = setTimeout(check, Math.min(2000 * 2 ** failures, 30000));
        failures++;
        return;
      }
      // A failed /me request during an outage can leave a returning player signed out.
      if (!me) {
        setQueueError('');
        if (sessionError && failures > 0) await reload();
        return;
      }
      try {
        const res = await api<{ active: MatchOffer | null; ticket: Ticket | null }>('/queue');
        if (stopped) return;
        setQueueError('');
        setOffer(res.active);
        if (res.ticket) {
          setMode(res.ticket.mode);
          setLevel(res.ticket.difficulty);
          setTicket(res.ticket);
        }
      } catch (e) {
        if (!stopped) setQueueError(e instanceof Error ? e.message : 'Could not check your queue.');
      }
    };
    let timer = setTimeout(check, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ready, api, me, reload, sessionError, retry]);
  useEffect(() => {
    if (!ticket) return;
    let stop = false;
    const poll = async () => {
      try {
        const result = await api<{ id: string | null }>('/queue', {
          mode: ticket.mode,
          difficulty: ticket.difficulty,
        });
        if (!stop && result.id) {
          router.push('/lobby/' + result.id);
          return;
        }
      } catch (e) {
        if (!stop) {
          setTicket(null);
          setError(e instanceof Error ? e.message : 'Queue unavailable.');
        }
        return;
      }
      if (!stop) timer = setTimeout(poll, 3000);
    };
    let timer = setTimeout(poll, 100);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [ticket, api, router]);
  async function play() {
    setBusy(true);
    setError('');
    try {
      if (!me || (mode === 'ranked' && !me.verified)) {
        const params = new URLSearchParams({ mode, difficulty: level });
        if (mode === 'private') params.set('minutes', String(minutes));
        router.push('/login?next=' + encodeURIComponent('/play?' + params));
        return;
      }
      if (mode === 'private') {
        const data = await api<{ id: string }>('/lobbies', { minutes, difficulty: level });
        router.push('/lobby/' + data.id);
      } else {
        setTicket({ mode, difficulty: level });
        setBusy(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to play.');
      setBusy(false);
    }
  }
  async function cancel() {
    setBusy(true);
    setTicket(null);
    try {
      const res = await api<{ active: MatchOffer | null }>('/queue', undefined, 'DELETE');
      setOffer(res.active);
    } catch {
      setError('Cancellation not confirmed. Your queue ticket expires after 45 seconds of inactivity.');
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || !!ticket;
  const duration = mode === 'private' ? minutes : 15;
  return (
    <main className="shell page">
      <div className="kicker">
        <i />
        Play
      </div>
      <h1>Set up a duel</h1>
      {offer && (
        <div className="notice spread">
          <span>
            {offer.status === 'lobby'
              ? 'Match found. Both players must confirm.'
              : 'Your duel is in progress.'}
          </span>
          <Button asChild>
            <Link href={(offer.status === 'lobby' ? '/lobby/' : '/duel/') + offer.id}>Return to match</Link>
          </Button>
        </div>
      )}
      <div className="duel-setup">
        <section>
          <h2 className="subheading">Game mode</h2>
          <div className="mode-tabs">
            {modes.map(([value, title, detail]) => (
              <button
                type="button"
                key={value}
                disabled={disabled}
                onClick={() => {
                  setMode(value);
                  setError('');
                }}
                aria-pressed={mode === value}
              >
                <Insignia mode={value} />
                <span>
                  <b>{title}</b>
                  <small>{detail}</small>
                </span>
                <i />
              </button>
            ))}
          </div>
          <div className="options">
            <fieldset disabled={disabled}>
              <legend>Difficulty</legend>
              <div className="switch">
                {['easy', 'medium'].map((v) => (
                  <button key={v} aria-pressed={level === v} onClick={() => setLevel(v)}>
                    {v}
                  </button>
                ))}
              </div>
            </fieldset>
            {mode === 'private' && (
              <fieldset disabled={disabled}>
                <legend>Time limit</legend>
                <div className="switch">
                  {[10, 15, 20].map((v) => (
                    <button key={v} aria-pressed={minutes === v} onClick={() => setMinutes(v)}>
                      {v} min
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        </section>
        <aside>
          <Insignia mode={mode} />
          <h2 className="subheading">
            {ticket ? 'Looking for a rival…' : modes.find((m) => m[0] === mode)?.[1]}
          </h2>
          <p className="muted">
            {mode === 'private'
              ? 'Share a link that expires in 15 minutes. You can adjust the rules until both players are ready.'
              : mode === 'ranked'
                ? 'Accept within 60 seconds. Your search expands across ratings as you wait.'
                : 'Accept within 60 seconds. Casual duels have no effect on ratings.'}
          </p>
          <div className="spec">
            <Clock3 size={16} />
            {duration} minutes <Code2 size={16} /> Python 3 or C++
          </div>
          {ticket ? (
            <Button variant="outline" onClick={cancel}>
              Leave queue
            </Button>
          ) : (
            <Button
              size="lg"
              disabled={
                !ready ||
                unreachable ||
                !!queueError ||
                busy ||
                !!offer ||
                (online === false && mode !== 'private')
              }
              onClick={play}
            >
              {busy
                ? 'Opening…'
                : !me || (mode === 'ranked' && !me.verified)
                  ? 'Continue'
                  : mode === 'private'
                    ? 'Create room'
                    : 'Join queue'}
              <ArrowRight />
            </Button>
          )}
          {unreachable ? (
            <p role="status" className="notice">
              Cannot reach the arena. Retrying automatically…
            </p>
          ) : queueError ? (
            <div role="alert" className="error">
              {queueError}{' '}
              <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
                Retry queue check
              </Button>
            </div>
          ) : (
            online === false && (
              <p className="notice">
                The code judge is offline. Private rooms are open, but duels cannot start yet.
              </p>
            )
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {me && (
            <Link className="textlink" href="/matches">
              Match history <ArrowRight size={14} />
            </Link>
          )}
        </aside>
      </div>
    </main>
  );
}
