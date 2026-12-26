import { useRef, useState } from 'react';
import { Braces, ChevronDown, ChevronUp, Play, RotateCcw, Send, Terminal } from 'lucide-react';
import { useSession } from '@/lib/session';
import type { Attempt, Problem } from '@/lib/api';
import type { RoomProps } from './Room';
import { Modal, errorText, Verdict } from './UI';
import { SplitHandle } from './SplitHandle';
import Source, { type Lang, languages } from './Source';
import { preferredLanguage, readDraft, rememberLanguage, saveDraft } from './drafts';
import s from './Arena.module.css';

const pending = (a: Attempt) => ['queued', 'running', 'judging'].includes(a.verdict);
type Kind = Attempt['kind'];
const bytes = (text: string) => new TextEncoder().encode(text).length;

function ConsoleResult({ attempt }: { attempt?: Attempt }) {
  if (!attempt)
    return <span className={s.muted}>Run your code or submit a solution to see results here.</span>;
  const run = attempt.kind === 'run';
  return (
    <>
      <div className={s.spread}>
        <Verdict run={run} verdict={attempt.verdict} />
        <span className={s.label}>
          {run ? 'Practice run' : 'Official'} · {languages[attempt.language]}
        </span>
      </div>
      {pending(attempt) && <p className={s.muted}>Waiting for the judge…</p>}
      {attempt.verdict === 'infra_error' && <p>The judge could not complete this attempt. Try again.</p>}
      {run && attempt.output != null && <pre>{attempt.output || '(empty output)'}</pre>}
      {(run || attempt.verdict === 'compile_error') && attempt.error && (
        <pre className={s.failure}>{attempt.error}</pre>
      )}
      {!run && !attempt.error && attempt.verdict === 'compile_error' && (
        <p>Run the samples to see compiler messages.</p>
      )}
      {!run && attempt.verdict === 'accepted' && <p>Checking submission order…</p>}
    </>
  );
}

type Props = RoomProps & { problem: Problem; ended: boolean };

export default function Workspace({ match, problem, sync, ended, now }: Props) {
  const { api } = useSession();
  const [language, setLanguage] = useState<Lang>(() => preferredLanguage(match));
  const [confirm, setConfirm] = useState<Lang | 'reset' | null>(null);
  const [drafts, setDrafts] = useState(() => ({
    python: readDraft(match, problem, 'python'),
    cpp: readDraft(match, problem, 'cpp'),
  }));
  const [unsaved, setUnsaved] = useState(false);
  const [section, setSection] = useState<'input' | 'result'>('input');
  const [custom, setCustom] = useState(false);
  const [stdin, setStdin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<Kind | null>(null);
  const [last, setLast] = useState<Attempt | null>(null);
  const [height, setHeight] = useState(66);
  const [collapsed, setCollapsed] = useState(false);
  const parent = useRef<HTMLDivElement>(null);
  const retry = useRef<{ request: string; key: string } | null>(null);
  const sending = useRef(false);

  const source = drafts[language];
  const history = [...match.attempts];
  if (last && !history.some((a) => a.id === last.id)) history.push(last);
  history.sort((a, b) => b.sequence - a.sequence);

  function edit(text: string) {
    setDrafts((current) => ({ ...current, [language]: text }));
    try {
      saveDraft(match, language, text);
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  }

  function wait(kind: Kind) {
    if (busy === kind || history.some((a) => a.kind === kind && pending(a))) return -1;
    const prior = history.find((a) => a.kind === kind);
    if (!prior || prior.verdict === 'infra_error') return 0;
    const cooldown = kind === 'run' ? 3000 : 5000;
    return Math.max(0, Math.ceil((Date.parse(prior.receivedAt) + cooldown - now) / 1000));
  }

  const runWait = wait('run');
  const submitWait = wait('submit');
  const blocked = ended || !match.judgeReady || !source.trim() || !!busy;
  async function send(kind: Kind) {
    if (sending.current || blocked || wait(kind)) return;
    setSection('result');
    setCollapsed(false);
    setError('');
    if (bytes(source) > 65536) return setError('Code exceeds the 64 KiB limit.');
    if (custom && kind === 'run' && bytes(stdin) > 16384)
      return setError('Custom input exceeds the 16 KiB limit.');
    const body = { language, source, kind, customInput: custom && kind === 'run' ? stdin : undefined };
    const request = JSON.stringify(body);
    sending.current = true;
    setBusy(kind);
    try {
      const key = retry.current?.request === request ? retry.current.key : crypto.randomUUID();
      retry.current = { request, key };
      const attempt = await api<Attempt>('/matches/' + match.id + '/attempts', { ...body, key });
      retry.current = null;
      setLast(attempt);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      sending.current = false;
      sync();
    }
  }

  return (
    <section className={s.editor} aria-label="Solution">
      <div className={s.toolbar}>
        <div className={s.editorTools}>
          <Braces size={17} />
          <select
            value={language}
            aria-label="Programming language"
            className={s.select}
            disabled={ended}
            onChange={(e) => setConfirm(e.target.value as Lang)}
          >
            <option value="python">Python 3</option>
            <option value="cpp">C++</option>
          </select>
          <button
            className={s.icon}
            disabled={ended}
            title="Reset code"
            aria-label="Reset code"
            onClick={() => setConfirm('reset')}
          >
            <RotateCcw size={15} />
          </button>
        </div>
        <div className={s.row}>
          <button
            className={s.secondary}
            title="Run samples or custom input (Ctrl + Enter)"
            disabled={blocked || !!runWait}
            onClick={() => send('run')}
          >
            <Play size={14} />
            {runWait < 0 ? 'Running' : runWait > 0 ? 'Run · ' + runWait : 'Run'}
          </button>
          <button
            className={s.primary}
            title="Submit against all tests (Ctrl + Shift + Enter)"
            disabled={blocked || !!submitWait}
            onClick={() => send('submit')}
          >
            <Send size={14} />
            {submitWait < 0 ? 'Judging' : submitWait > 0 ? 'Submit · ' + submitWait : 'Submit'}
          </button>
        </div>
      </div>
      {unsaved && <div className={s.message}>Local draft storage unavailable. Keep this tab open.</div>}
      <div
        ref={parent}
        className={s.stack}
        style={{
          gridTemplateRows: collapsed ? 'minmax(0,1fr) 40px' : 'minmax(0,' + height + '%) 8px minmax(0,1fr)',
        }}
      >
        <Source
          key={language}
          language={language}
          value={source}
          onChange={edit}
          readOnly={ended}
          run={() => void send('run')}
          submit={() => void send('submit')}
        />
        {!collapsed && (
          <SplitHandle
            parent={parent}
            axis="horizontal"
            min={30}
            max={80}
            value={height}
            setValue={setHeight}
            label="Editor height"
          />
        )}
        <div className={s.console}>
          <div className={s.consoleTabs}>
            <button
              className={s.tab}
              aria-pressed={section === 'input'}
              onClick={() => {
                setCollapsed(false);
                setSection('input');
              }}
            >
              <Terminal size={15} /> Test cases
            </button>
            <button
              className={s.tab}
              aria-pressed={section === 'result'}
              onClick={() => {
                setCollapsed(false);
                setSection('result');
              }}
            >
              Result
              {section !== 'result' && history[0] && (
                <Verdict run={history[0].kind === 'run'} verdict={history[0].verdict} />
              )}
            </button>
            <button
              className={s.icon}
              aria-label={collapsed ? 'Expand console' : 'Collapse console'}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>
          </div>
          {!collapsed &&
            (section === 'input' ? (
              <div className={s.consoleContent}>
                <div className={s.row}>
                  <div className={s.segmented}>
                    <button aria-pressed={!custom} onClick={() => setCustom(false)}>
                      Samples ({problem.samples.length})
                    </button>
                    <button aria-pressed={custom} onClick={() => setCustom(true)}>
                      Custom input
                    </button>
                  </div>
                  <span className={s.hint}>Run · Ctrl + Enter</span>
                </div>
                {custom ? (
                  <textarea
                    className={s.textarea}
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-label="Custom input"
                    placeholder="Enter stdin (up to 16 KiB)"
                  />
                ) : (
                  problem.samples.map((sample, i) => (
                    <div className={s.sample} key={i}>
                      <div>
                        <span className={s.label}>Input {i + 1}</span>
                        <pre>{sample.input}</pre>
                      </div>
                      <div>
                        <span className={s.label}>Expected</span>
                        <pre>{sample.output}</pre>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className={s.consoleContent} aria-live="polite">
                {busy ? (
                  <p className={s.waiting}>Sending to judge…</p>
                ) : error ? (
                  <p className={s.failure}>{error}</p>
                ) : (
                  <ConsoleResult attempt={history[0]} />
                )}
              </div>
            ))}
        </div>
      </div>
      {confirm && (
        <Modal
          title={confirm === 'reset' ? 'Reset this solution?' : 'Switch to ' + languages[confirm] + '?'}
          close={() => setConfirm(null)}
        >
          <p>
            {confirm === 'reset'
              ? 'This replaces your current draft with the starter code. There’s no undo.'
              : 'Each language has its own draft. Your current code stays in this tab when you switch.'}
          </p>
          <div className={s.actions}>
            <button className={s.secondary} onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              className={confirm === 'reset' ? s.danger : s.primary}
              onClick={() => {
                if (confirm === 'reset') edit(problem.starter[language]);
                else {
                  rememberLanguage(match, confirm);
                  setLanguage(confirm);
                }
                setConfirm(null);
              }}
            >
              {confirm === 'reset' ? 'Reset code' : 'Switch language'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
