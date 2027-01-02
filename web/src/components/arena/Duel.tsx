import { useRef, useState } from 'react';
import { Clock3, FileText, Flag, History, LogOut, Timer } from 'lucide-react';
import Versus, { Helmet } from '../Versus';
import type { Player, Match, Problem } from '@/lib/api';
import type { RoomProps } from './Room';
import { Brand, CopyText, elapsed, Modal, seconds, Signal, Verdict } from './UI';
import { SplitHandle } from './SplitHandle';
import Workspace from './Workspace';
import s from './Arena.module.css';

function Competitor({ player, me, away }: { player: Player; me?: boolean; away: boolean }) {
  return (
    <div className={s.player}>
      <span className={s.avatar}>
        <Helmet away={away} />
      </span>
      <div>
        <div className={s.name}>
          {player.name}
          {me && <span>You</span>}
        </div>
        <div className={s.progress}>
          <i className={player.online ? s.dot : s.disconnected} />
          {player.online ? player.progress : 'Disconnected'}
        </div>
      </div>
    </div>
  );
}

function Instructions({ match, problem }: { match: Match; problem: Problem }) {
  const [timeline, setTimeline] = useState(false);
  const attempts = match.attempts.filter((a) => a.kind === 'submit').sort((a, b) => b.sequence - a.sequence);
  return (
    <section className={s.instructions} aria-label="Problem and submissions">
      <nav className={s.tabBar}>
        <button className={s.tab} aria-pressed={!timeline} onClick={() => setTimeline(false)}>
          <FileText size={15} /> Problem
        </button>
        <button className={s.tab} aria-pressed={timeline} onClick={() => setTimeline(true)}>
          <History size={15} /> Submissions{attempts.length ? ' (' + attempts.length + ')' : ''}
        </button>
      </nav>
      {timeline ? (
        <div className={s.problem} tabIndex={0}>
          <h2>Your submissions</h2>
          <p>Only official submissions count. Times measure elapsed time at server receipt.</p>
          {attempts.length === 0 && <p className={s.muted}>No submissions yet.</p>}
          {attempts.map((a) => (
            <div key={a.id} className={s.entry}>
              <code>{elapsed(Date.parse(a.receivedAt) - Date.parse(match.startAt!))}</code>
              <Verdict verdict={a.verdict} />
              <span>{a.language === 'python' ? 'Python' : 'C++'}</span>
            </div>
          ))}
        </div>
      ) : (
        <article className={s.problem} tabIndex={0}>
          <div className={s.meta}>
            <span className={problem.difficulty === 'easy' ? s.easy : s.medium}>{problem.difficulty}</span>
            <span className={s.row}>
              <Timer size={14} /> {problem.cpuSeconds} s
            </span>
            <span>{problem.memoryKb / 1024} MB</span>
          </div>
          <h1>{problem.title}</h1>
          <p>{problem.statement}</p>
          <h2>Input</h2>
          <p>{problem.input}</p>
          <h2>Output</h2>
          <p>{problem.output}</p>
          <h2>Constraints</h2>
          <ul>
            {problem.constraints.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          {problem.samples.map((sample, i) => (
            <section key={i}>
              <h2>Example {i + 1}</h2>
              <div className={s.example}>
                <div className={s.spread}>
                  <span className={s.label}>Input</span>
                  <CopyText text={sample.input} label={'Copy example ' + (i + 1)} compact />
                </div>
                <pre>{sample.input}</pre>
                <div className={s.label}>Output</div>
                <pre>{sample.output}</pre>
              </div>
            </section>
          ))}
          <p className={s.muted}>
            Outputs are compared by whitespace-separated tokens. Sample runs do not count toward your result.
          </p>
        </article>
      )}
    </section>
  );
}

export default function Duel(props: RoomProps) {
  const { match, pending, action, report, online, now } = props;
  const [split, setSplit] = useState(39);
  const [leaving, setLeaving] = useState(false);
  const parent = useRef<HTMLDivElement>(null);
  const [self, opponent] =
    match.host.id === match.meId ? [match.host, match.guest] : [match.guest, match.host];
  const untilStart = match.startAt ? Date.parse(match.startAt) - now : 0;
  const remaining = match.deadlineAt ? Date.parse(match.deadlineAt) - now : 0;
  const ended = match.status === 'finalizing' || remaining <= 0;
  return (
    <div className={s.duel}>
      <header className={s.bar}>
        <Brand />
        <div className={s.faceoff}>
          {self && <Competitor player={self} away={self.id !== match.host.id} me />}
          <span
            role="timer"
            className={!ended && remaining <= 60000 ? s.urgent : s.timer}
            title={ended ? 'Submissions locked' : 'Time remaining'}
          >
            <Clock3 size={17} /> {ended ? 'Locked' : seconds(Math.min(match.minutes * 60000, remaining))}
          </span>
          {opponent && <Competitor player={opponent} away={opponent.id !== match.host.id} />}
        </div>
        <div className={s.actions}>
          <Signal connected={online} />
          <button className={s.icon} title="Report" aria-label="Report" onClick={report}>
            <Flag size={16} />
          </button>
          <button
            className={s.quiet}
            aria-label="Concede duel"
            disabled={pending || ended}
            onClick={() => setLeaving(true)}
          >
            <LogOut size={16} /> <span>Concede</span>
          </button>
        </div>
      </header>
      <div className={s.mobile}>For more editing space, use a desktop browser.</div>
      {ended && (
        <div className={s.notice} role="status">
          Finalizing submissions. The server is checking earlier attempts before deciding the result.
        </div>
      )}
      {!ended && !match.judgeReady && (
        <div className={s.message} role="alert">
          Judging unavailable. Your editor is still open.
        </div>
      )}
      {!ended && !online && (
        <div className={s.message} role="status">
          Restoring live updates. The match clock keeps running.
        </div>
      )}
      {untilStart > 0 || !match.problem ? (
        <div className={s.countdown}>
          <span className={s.label}>
            {match.mode} duel · {match.minutes} min · {match.difficulty}
          </span>
          <Versus />
          <div className={s.contenders}>
            <strong>{match.host.name}</strong>
            <strong>{match.guest?.name}</strong>
          </div>
          <h1>{untilStart > 0 ? 'Starting in ' + Math.ceil(untilStart / 1000) : 'Opening problem…'}</h1>
        </div>
      ) : (
        <div className={s.grid} ref={parent} style={{ gridTemplateColumns: split + '% 8px minmax(0, 1fr)' }}>
          <Instructions match={match} problem={match.problem} />
          <SplitHandle
            parent={parent}
            axis="vertical"
            min={26}
            max={53}
            value={split}
            setValue={setSplit}
            label="Problem width"
          />
          <Workspace key={match.id} {...props} problem={match.problem} ended={ended} />
        </div>
      )}
      {leaving && (
        <Modal title="Concede this duel?" close={() => setLeaving(false)}>
          <p>
            This gives your opponent the win unless an earlier submission decides the outcome. You can’t undo
            a concession.
          </p>
          <div className={s.actions}>
            <button className={s.secondary} onClick={() => setLeaving(false)}>
              Keep playing
            </button>
            <button
              className={s.danger}
              disabled={pending || ended}
              onClick={() => {
                setLeaving(false);
                void action('concede');
              }}
            >
              Concede
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
