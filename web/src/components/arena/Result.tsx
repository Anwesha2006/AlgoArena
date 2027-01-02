import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BrainCircuit, Check, Flag, History, RotateCcw, Swords, Trash2 } from 'lucide-react';
import { Helmet } from '../Versus';
import type { Feedback, Match, Player } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { RoomProps } from './Room';
import { Brand, elapsed, errorText, seconds, Signal, Verdict } from './UI';
import s from './Arena.module.css';

function Score({ player, match }: { player: Player; match: Match }) {
  const winner = player.id === match.winnerId;
  return (
    <div className={s.score}>
      <div className={s.name}>
        {player.name}
        {player.id === match.meId && <span>You</span>}
      </div>
      <span>{player.attempts}</span>
      <span>
        {player.delta !== null ? (
          <strong className={player.delta > 0 ? s.success : player.delta < 0 ? s.failure : s.muted}>
            {player.delta > 0 && '+'}
            {player.delta}
          </strong>
        ) : (
          '—'
        )}
      </span>
      {winner ? (
        <span className={s.success}>
          <Check size={16} /> Win
        </span>
      ) : (
        <span className={s.muted}>
          {match.status === 'cancelled' ? 'Void' : match.winnerId ? 'Loss' : 'Draw'}
        </span>
      )}
    </div>
  );
}

function Coach({ match }: { match: Match }) {
  const { api, me } = useSession();
  const path = '/matches/' + match.id + '/coach';
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    api<Feedback | null>(path)
      .then((data) => {
        if (mounted) setFeedback(data);
      })
      .catch((e) => {
        if (mounted) setError(errorText(e));
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, [path, api]);

  async function request() {
    setBusy(true);
    setError('');
    try {
      if (feedback) {
        await api(path, undefined, 'DELETE');
        setFeedback(null);
        setConsent(false);
      } else if (consent && match.coachEnabled) {
        setFeedback(await api<Feedback>(path, { consent: true }));
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={s.coach}>
      <h2>
        <BrainCircuit size={19} /> AI coach
      </h2>
      {feedback ? (
        <>
          <h3>Strengths</h3>
          <p>{feedback.strengths}</p>
          <h3>Next steps</h3>
          <p>{feedback.improvements}</p>
          <h3>Estimated complexity</h3>
          <p>{feedback.complexity}</p>
          <h3>Try next</h3>
          <p>{feedback.nextProblem}</p>
          <button className={s.quiet} onClick={request} disabled={busy}>
            <Trash2 size={15} /> Delete feedback
          </button>
        </>
      ) : !me?.verified || me.guest ? (
        <p>Coaching requires a verified account at the time of play.</p>
      ) : !match.coachEnabled ? (
        <p>Coaching is unavailable for this duel.</p>
      ) : (
        <>
          <p>
            Get a private review of your approach and a suggestion for what to practice next. AI feedback can
            be inaccurate.
          </p>
          <label className={s.consent}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            Send my latest submitted code, the problem statement, and my submission times and verdicts to
            Gemini for this review. Save the feedback to my account.
          </label>
          <button className={s.secondary} disabled={!consent || busy} onClick={request}>
            {busy && consent ? 'Reviewing…' : 'Get feedback'} <ArrowRight size={15} />
          </button>
        </>
      )}
      {error && (
        <div className={s.error} role="alert">
          {error}
        </div>
      )}
    </section>
  );
}

export default function Result({ match, online, now, pending, action, report }: RoomProps) {
  const router = useRouter();
  const initialRematch = useRef(match.rematchId);
  const cancelled = match.status === 'cancelled';
  const won = match.winnerId === match.meId;
  const winner = match.winnerId === match.host.id ? match.host : match.guest;
  const result = cancelled ? 'No contest' : won ? 'Victory' : match.winnerId ? 'Defeat' : 'Draw';
  const remaining = match.rematchExpires ? Date.parse(match.rematchExpires) - now : 0;
  const offered = remaining > 0 && match.rematchBy;
  const requested = offered === match.meId;
  const attempts = match.attempts.filter((a) => a.kind === 'submit').sort((a, b) => a.sequence - b.sequence);
  const { rematchId } = match;

  useEffect(() => {
    if (!initialRematch.current && rematchId) router.replace('/lobby/' + rematchId);
  }, [rematchId, router]);

  return (
    <>
      <header className={s.bar}>
        <Brand />
        <div className={s.actions}>
          <Signal connected={online} />
          <Link href="/matches" className={s.quiet}>
            <History size={16} /> History
          </Link>
          {match.guest && (
            <button className={s.secondary} onClick={report}>
              <Flag size={16} /> Report
            </button>
          )}
        </div>
      </header>
      <div className={s.results}>
        <div className={s.label}>
          <Swords size={16} /> {match.mode} duel · {match.minutes} min
        </div>
        <div className={s.outcome}>
          <h1 className={won ? s.success : undefined}>{result}</h1>
          {match.winnerId && <Helmet away={match.winnerId !== match.host.id} />}
        </div>
        <p className={s.summary}>
          {[
            match.problem?.title,
            match.reason,
            match.solveMs != null && (won ? 'You' : winner?.name) + ' solved in ' + elapsed(match.solveMs),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {offered && !rematchId && (
          <p role="status" className={s.notice}>
            {requested ? 'Waiting for your opponent' : 'Your opponent wants a rematch'} · {seconds(remaining)}
          </p>
        )}
        <div className={s.actions}>
          {rematchId ? (
            <Link className={s.primary} href={'/lobby/' + rematchId}>
              <RotateCcw size={16} /> Open rematch
            </Link>
          ) : (
            match.startAt &&
            match.guest && (
              <button
                className={s.primary}
                onClick={() => action('rematch')}
                disabled={pending || !!requested}
              >
                <RotateCcw size={16} />{' '}
                {requested ? 'Invite sent' : offered ? 'Accept rematch' : 'Unranked rematch'}
              </button>
            )
          )}
          <Link className={s.secondary} href="/play">
            Play again <ArrowRight size={16} />
          </Link>
        </div>
        <div className={s.columns}>
          <div>
            <div className={s.score}>
              <span className={s.label}>Player</span>
              <span className={s.label}>Tries</span>
              <span className={s.label}>Elo</span>
              <span className={s.label}>Result</span>
            </div>
            <Score player={match.host} match={match} />
            {match.guest && <Score player={match.guest} match={match} />}
            <h2>Your submission timeline</h2>
            {!attempts.length && <p className={s.muted}>You didn’t submit a solution.</p>}
            {attempts.map((attempt) => (
              <div className={s.entry} key={attempt.id}>
                <code>{elapsed(Date.parse(attempt.receivedAt) - Date.parse(match.startAt!))}</code>
                <Verdict verdict={attempt.verdict} />
                <span>{attempt.language === 'python' ? 'Python' : 'C++'}</span>
              </div>
            ))}
          </div>
          {!cancelled && attempts.length > 0 && <Coach match={match} />}
        </div>
      </div>
    </>
  );
}
