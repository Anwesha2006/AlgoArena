'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Link2, Swords, Shield, Shuffle, Clock3, Code2 } from 'lucide-react';
import { useSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
type Mode = 'private' | 'casual' | 'ranked';
type Ticket = { difficulty: string; mode: Mode };
type MatchOffer = { id: string; status: string };
const modes = [
  ['private', 'Challenge a friend', 'Send a private invite link.', Link2],
  ['casual', 'Quick match', 'Play an unrated rival.', Shuffle],
  ['ranked', 'Ranked duel', 'Compete for ELO.', Shield],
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
    [online, setOnline] = useState<boolean>();
  const { ready, me, api } = useSession();
  const router = useRouter();
  const state = useCallback(async () => {
    const health = await api<{ judgeReady: boolean }>('/health');
    setOnline(health.judgeReady);
    if (!me) return;
    const res = await api<{ active: MatchOffer | null; ticket: Ticket | null }>('/queue');
    setOffer(res.active);
    if (res.ticket) {
      setMode(res.ticket.mode);
      setLevel(res.ticket.difficulty);
      setTicket(res.ticket);
    }
  }, [api, me]);
  useEffect(() => {
    if (ready) {
      const timer = setTimeout(
        () => void state().catch(() => setError('The arena service is unavailable. Refresh to retry.')),
        0,
      );
      return () => clearTimeout(timer);
    }
  }, [ready, state]);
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
            {modes.map(([value, title, detail, Icon]) => (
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
                <Icon />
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
          <Swords size={32} color="var(--aqua)" />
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
              disabled={!ready || busy || !!offer || (online === false && mode !== 'private')}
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
          {online === false && (
            <p className="notice">
              The code judge is offline. Private rooms are open, but duels cannot start yet.
            </p>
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
