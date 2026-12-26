import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Check, Copy, Wifi, WifiOff, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import s from './Arena.module.css';

export function Brand() {
  return (
    <Link href="/" className={s.brand} aria-label="AlgoArena home">
      <Image unoptimized src="/mark.svg" width={30} height={30} alt="" />
      <span>AlgoArena</span>
    </Link>
  );
}

export function Signal({ connected }: { connected: boolean }) {
  const Icon = connected ? Wifi : WifiOff;
  const text = connected ? 'Live' : 'Reconnecting';
  return (
    <span role="status" className={connected ? s.live : s.offline} title={text}>
      <Icon size={16} aria-label={text} /> <span>{text}</span>
    </span>
  );
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={ref} className={s.modal} aria-labelledby="dialog-heading" onCancel={close}>
      <div className={s.modalHead}>
        <h2 id="dialog-heading">{title}</h2>
        <button type="button" className={s.icon} onClick={close} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function seconds(milliseconds: number) {
  const count = Math.max(0, Math.ceil(milliseconds / 1000));
  const parts = [Math.floor(count / 60) % 60, count % 60];
  if (count >= 3600) parts.unshift(Math.floor(count / 3600));
  return parts.map((n) => String(n).padStart(2, '0')).join(':');
}

export function elapsed(milliseconds: number) {
  const duration = Math.max(0, milliseconds);
  return seconds(duration - (duration % 1000)) + '.' + String(duration % 1000).padStart(3, '0');
}

export function CopyText({ text, label, compact }: { text: string; label: string; compact?: boolean }) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2300);
    return () => clearTimeout(timer);
  }, [status]);
  const Icon = status === 'Copied' ? Check : Copy;
  return (
    <button
      className={compact && !status ? s.icon : s.secondary}
      type="button"
      aria-label={status || label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus('Copied');
        } catch {
          setStatus('Select to copy');
        }
      }}
    >
      <Icon size={15} /> {status || (!compact && label)}
    </button>
  );
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Network error. Please retry.';

export const verdictLabels: Record<string, string> = {
  queued: 'Queued',
  running: 'Judging',
  judging: 'Judging',
  accepted: 'Accepted',
  success: 'Completed',
  wrong_answer: 'Wrong answer',
  compile_error: 'Compile error',
  runtime_error: 'Runtime error',
  time_limit: 'Time limit exceeded',
  memory_limit: 'Memory limit exceeded',
  infra_error: 'Judge unavailable',
};

export function Verdict({ verdict, run }: { verdict: string; run?: boolean }) {
  const passed = ['accepted', 'success'].includes(verdict);
  const pending = ['queued', 'running', 'judging'].includes(verdict);
  return (
    <strong className={pending ? s.waiting : passed ? s.success : s.failure}>
      {run && verdict === 'accepted' ? 'Samples passed' : verdictLabels[verdict] || verdict}
    </strong>
  );
}
