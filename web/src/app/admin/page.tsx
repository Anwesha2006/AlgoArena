'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Archive,
  Ban,
  Check,
  ClipboardCheck,
  FilePlus,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/session';
import type { Problem } from '@/lib/api';
import s from './admin.module.css';

type AdminData = {
  counts: { active: number; pending: number; users: number };
  paused: boolean;
  judgeReady: boolean;
  reports: {
    id: string;
    category: string;
    details: string;
    matchId: string;
    reporter: string;
    target: string | null;
    resolved: boolean;
    createdAt: string;
  }[];
  problems: { id: string; title: string; difficulty: string; status: string; version: number }[];
  audit: { actor: string; target: string; action: string; reason: string; createdAt: string }[];
  suspended: { id: string; username: string }[];
};

const actions = {
  pause: 'Pause judging',
  resume: 'Resume judging',
  ban: 'Suspend player',
  unban: 'Restore access',
  resolve: 'Resolve report',
  publish: 'Publish problem',
  archive: 'Archive problem',
  review: 'Mark reviewed',
  draft: 'Save draft',
};
type Action = keyof typeof actions;
type Selection = { action: Action; target: string };
const tabs = ['Reports', 'Problems', 'Suspensions', 'Audit log'] as const;
const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not complete this request.');
const template = JSON.stringify(
  {
    id: '',
    version: 1,
    title: '',
    difficulty: 'easy',
    tags: [''],
    statement: '',
    input: '',
    output: '',
    constraints: [''],
    samples: [
      { input: '', output: '' },
      { input: '', output: '' },
    ],
    starter: { python: '', cpp: '' },
    cpuSeconds: 2,
    memoryKb: 131072,
    hidden: Array.from({ length: 3 }, () => ({ input: '', output: '' })),
    reference: '',
  },
  null,
  2,
);

function Time({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>;
}

function Dialog({
  children,
  title,
  close,
  busy,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      className={s.dialog}
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else close();
      }}
    >
      <div className={s.row}>
        <h2 id="dialog-title">{title}</h2>
        <Button size="icon" variant="ghost" disabled={busy} onClick={close} aria-label="Close">
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  );
}

function Change({
  selection: { action, target },
  close,
  changed,
}: {
  selection: Selection;
  close: () => void;
  changed: () => void;
}) {
  const { api } = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const risky = ['pause', 'archive', 'ban'].includes(action);
  const draft = action === 'draft';

  return (
    <Dialog title={actions[action]} close={close} busy={pending}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          const form = new FormData(event.currentTarget);
          const reason = String(form.get('reason')).trim();
          if (reason.length < 5) return setError('Give a reason in at least five characters.');
          let problem: unknown;
          if (draft) {
            try {
              problem = JSON.parse(String(form.get('problem')));
            } catch {
              return setError('Problem JSON is invalid. Check the field names, quotes and trailing commas.');
            }
          }
          setPending(true);
          setError('');
          try {
            if (draft) await api('/admin/draft', { problem, reason });
            else await api('/admin', { action, target, reason });
            changed();
          } catch (e) {
            setError(message(e));
            setPending(false);
          }
        }}
      >
        {draft ? (
          <>
            <p>
              Paste one original problem as JSON. Use a lowercase ID of 2–50 letters, digits, hyphens or
              underscores. Set difficulty to easy or medium, CPU to 1 or 2 seconds and memory to 131072 KiB.
            </p>
            <p>
              Provide one or two samples, both starter programs, three to six hidden tests and a Python
              reference. Use distinct inputs and cover edge and performance cases. Verify outputs offline
              before review.
            </p>
            <p>
              Private cases and reference code cannot be retrieved here after submission. Keep your own
              authorized copy.
            </p>
            <label>
              Problem JSON
              <textarea
                name="problem"
                className={s.editor}
                required
                defaultValue={template}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
              />
            </label>
          </>
        ) : (
          <p>
            Target <code>{target}</code>
          </p>
        )}
        {action === 'pause' && (
          <p>
            This cancels all active and finalizing duels immediately. Players will be unable to start duels or
            send code for judging.
          </p>
        )}
        {action === 'ban' && <p>This blocks access and cancels the player’s lobbies and ongoing duels.</p>}
        {action === 'publish' && (
          <p>
            This version will become available for new duels. Previously published versions of this problem
            will be archived.
          </p>
        )}
        {action === 'archive' && <p>New duels will no longer use this version.</p>}
        {action === 'review' && (
          <label className={s.check}>
            <input type="checkbox" required /> I checked the public problem, private fixture coverage and
            reference results offline.
          </label>
        )}
        <label>
          Reason for the audit log
          <textarea
            required
            name="reason"
            minLength={5}
            maxLength={300}
            placeholder="Describe the decision. Omit secrets, private tests and source code."
          />
        </label>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.buttons}>
          <Button variant="outline" type="button" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button variant={risky ? 'destructive' : 'default'} disabled={pending}>
            {pending ? 'Saving…' : actions[action]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type Puzzle = AdminData['problems'][number];

function Preview({
  puzzle,
  close,
  change,
}: {
  puzzle: Puzzle;
  close: () => void;
  change: (s: Selection) => void;
}) {
  const { api } = useSession();
  const [data, setData] = useState<Problem | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let open = true;
    api<Problem>('/admin/problems/' + encodeURIComponent(puzzle.id))
      .then((result) => {
        if (open) setData(result);
      })
      .catch((e) => {
        if (open) setError(message(e));
      });
    return () => {
      open = false;
    };
  }, [puzzle.id, api]);
  const action =
    puzzle.status === 'draft'
      ? 'review'
      : puzzle.status === 'reviewed'
        ? 'publish'
        : puzzle.status === 'published'
          ? 'archive'
          : null;
  return (
    <Dialog title={puzzle.title} close={close}>
      {data ? (
        <article>
          <p className={s.meta}>
            v{data.version} · {data.difficulty} · {data.cpuSeconds}s · {data.memoryKb / 1024} MB ·{' '}
            {data.tags.join(', ')}
          </p>
          <p>{data.statement}</p>
          <h3>Input</h3>
          <p>{data.input}</p>
          <h3>Output</h3>
          <p>{data.output}</p>
          <h3>Constraints</h3>
          <p>{data.constraints.join('\n')}</p>
          {data.samples.map((sample, i) => (
            <div key={i}>
              <h3>Sample {i + 1}</h3>
              <pre>
                Input{'\n'}
                {sample.input}
                {'\n'}Expected{'\n'}
                {sample.output}
              </pre>
            </div>
          ))}
          <h3>Python starter</h3>
          <pre>{data.starter.python}</pre>
          <h3>C++ starter</h3>
          <pre>{data.starter.cpp}</pre>
          {action && (
            <Button
              variant={action === 'archive' ? 'destructive' : 'default'}
              onClick={() => change({ action, target: puzzle.id })}
            >
              {action === 'archive' ? <Archive /> : <ClipboardCheck />}
              {actions[action]}
            </Button>
          )}
        </article>
      ) : (
        <p role="status">{error || 'Loading public problem…'}</p>
      )}
    </Dialog>
  );
}

function Controls() {
  const { api } = useSession();
  const [data, setData] = useState<AdminData | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [preview, setPreview] = useState<Puzzle | null>(null);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Reports');
  const [resolved, setResolved] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api<AdminData>('/admin'));
    } catch (e) {
      setError(message(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    const id = setTimeout(refresh, 0);
    return () => clearTimeout(id);
  }, [refresh]);

  const reports = data?.reports.filter((item) => resolved === item.resolved) ?? [];
  const ready = data?.judgeReady && !data.paused;
  function change(selection: Selection) {
    setSuccess('');
    setPreview(null);
    setSelection(selection);
  }
  return (
    <>
      <div className={s.row}>
        <h1>Administration</h1>
        <Button variant="outline" disabled={loading} onClick={refresh}>
          <RefreshCw />
          {loading ? 'Loading…' : 'Refresh'}
        </Button>
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {success && (
        <p role="status" className={s.success}>
          {success}
        </p>
      )}
      {data && (
        <>
          <section className={s.stats} aria-label="Operational status">
            <div>
              Active duels<strong>{data.counts.active}</strong>
            </div>
            <div>
              Pending jobs<strong>{data.counts.pending}</strong>
            </div>
            <div>
              Users<strong>{data.counts.users}</strong>
            </div>
            <div>
              Judge
              <strong className={ready ? s.success : s.error}>
                {data.paused ? 'Paused' : ready ? 'Ready' : 'Offline'}
              </strong>
            </div>
            <Button
              variant={data.paused ? 'outline' : 'destructive'}
              disabled={loading}
              onClick={() => change({ action: data.paused ? 'resume' : 'pause', target: 'judge' })}
            >
              {data.paused ? (
                <>
                  <Play /> Resume judging
                </>
              ) : (
                <>
                  <Pause /> Pause judging
                </>
              )}
            </Button>
          </section>
          <nav className={s.tabs} aria-label="Admin sections">
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  setTab(t);
                  setSuccess('');
                }}
              >
                {t}
              </button>
            ))}
          </nav>
          {tab === 'Reports' && (
            <>
              <div className={s.row}>
                <h2>{resolved ? 'Resolved' : 'Open'} reports</h2>
                <Button variant="outline" size="sm" onClick={() => setResolved(!resolved)}>
                  Show {resolved ? 'open' : 'resolved'}
                </Button>
              </div>
              {data.reports.length === 100 && (
                <p className={s.meta}>Showing up to 100 recent reports. Open reports appear first.</p>
              )}
              {!reports.length && <p className={s.empty}>No {resolved ? 'resolved' : 'open'} reports.</p>}
              {reports.map((r) => (
                <div key={r.id} className={s.item}>
                  <div>
                    <h3>
                      {r.category} · <Time value={r.createdAt} />
                    </h3>
                    {r.details && <p>{r.details}</p>}
                    <p className={s.meta}>
                      Match {r.matchId} · Reporter {r.reporter}
                      {r.target && ' · Target ' + r.target}
                    </p>
                  </div>
                  <div className={s.buttons}>
                    {r.target && !data.suspended.some((p) => p.id === r.target) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => change({ action: 'ban', target: r.target! })}
                      >
                        <Ban /> Suspend
                      </Button>
                    )}
                    {!resolved && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => change({ action: 'resolve', target: r.id })}
                      >
                        <Check /> Resolve
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
          {tab === 'Problems' && (
            <>
              <div className={s.row}>
                <h2>Problem bank</h2>
                <Button size="sm" onClick={() => change({ action: 'draft', target: '' })}>
                  <FilePlus /> New draft
                </Button>
              </div>
              {!data.problems.length && <p className={s.empty}>The bank is empty.</p>}
              {data.problems.map((p) => (
                <div key={p.id} className={s.item}>
                  <div>
                    <h3>{p.title}</h3>
                    <p className={s.meta}>
                      {p.id} · v{p.version} · {p.difficulty}
                    </p>
                  </div>
                  <div className={s.buttons}>
                    <span className={p.status === 'published' ? s.success : s.meta}>{p.status}</span>
                    <Button variant="outline" size="sm" onClick={() => setPreview(p)}>
                      Inspect
                    </Button>
                  </div>
                </div>
              ))}
            </>
          )}
          {tab === 'Suspensions' && (
            <>
              <h2>Suspended players</h2>
              {!data.suspended.length && <p className={s.empty}>No suspended players.</p>}
              {data.suspended.map((user) => (
                <div className={s.item} key={user.id}>
                  <div>
                    <h3>@{user.username}</h3>
                    <p className={s.meta}>{user.id}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => change({ action: 'unban', target: user.id })}
                  >
                    Restore access
                  </Button>
                </div>
              ))}
            </>
          )}
          {tab === 'Audit log' && (
            <>
              <h2>Audit log</h2>
              {data.audit.length === 100 && <p className={s.meta}>Latest 100 actions</p>}
              {!data.audit.length && <p className={s.empty}>No administrative actions recorded.</p>}
              {data.audit.map((item, i) => (
                <div className={s.item} key={i}>
                  <div>
                    <h3>
                      {item.action} · <Time value={item.createdAt} />
                    </h3>
                    <p>{item.reason}</p>
                    <p className={s.meta}>
                      Actor {item.actor} · Target {item.target}
                    </p>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}
      {preview && <Preview puzzle={preview} close={() => setPreview(null)} change={change} />}
      {selection && (
        <Change
          selection={selection}
          close={() => setSelection(null)}
          changed={() => {
            setSelection(null);
            setSuccess('Saved. This action was recorded in the audit log.');
            void refresh();
          }}
        />
      )}
    </>
  );
}

export default function Admin() {
  const { ready, me, error } = useSession();
  return (
    <main className={s.page}>
      <div className={s.eyebrow}>
        <ShieldCheck size={15} /> Operations
      </div>
      {!ready ? (
        <p role="status">Checking access…</p>
      ) : me?.admin ? (
        <Controls />
      ) : (
        <>
          <h1>Administrator access required</h1>
          <p className={s.empty}>{error || 'Only authorized administrators can view this page.'}</p>
          <Button asChild variant="outline">
            <Link href={me ? '/' : '/login?next=/admin'}>{me ? 'Home' : 'Sign in'}</Link>
          </Button>
        </>
      )}
    </main>
  );
}
