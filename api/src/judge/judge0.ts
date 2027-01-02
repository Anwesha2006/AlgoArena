import { setTimeout as pause } from 'node:timers/promises';
import { z } from 'zod';
import type { Outcome, Task } from './types';

const languageIds = { python: 71, cpp: 54 } as const;
const token = z.string().uuid();
const ticket = z.object({ token });
const row = ticket.extend({
  status_id: z.number().int(),
  language_id: z.number().int(),
  memory: z.number().nullable(),
  stdout: z.string().nullable(),
  stderr: z.string().nullish(),
  compile_output: z.string().nullish(),
});
type Result = z.infer<typeof row>;
type Case = { input: string; output?: string };

const encode = (value: string) => Buffer.from(value).toString('base64');
const decode = (value?: string | null) => {
  if (!value) return '';
  // Judge0 wraps base64 in lines. Node's permissive decoder alone would
  // silently turn a malformed response into a user's wrong answer.
  const compact = value.replace(/[\r\n]/g, '');
  const bytes = Buffer.from(compact, 'base64');
  if (bytes.toString('base64') !== compact) throw new Error('Malformed Judge0 encoding');
  return bytes.toString('utf8');
};

function visible(text: string) {
  const safe = text.replaceAll('\0', '\uFFFD');
  const bytes = Buffer.from(safe);
  if (bytes.length <= 8192) return safe;
  return bytes.subarray(0, 8140).toString() + '\n… [truncated]';
}

const normalize = (text: string) => text.replace(/[ \t\r\n\v\f]+/g, ' ').replace(/^ | $/g, '');

function verdict(result: Result, expected: string | undefined, limit: number): Outcome['verdict'] {
  switch (result.status_id) {
    case 3:
      if (expected === undefined) return 'success';
      return normalize(decode(result.stdout)) === normalize(expected) ? 'accepted' : 'wrong_answer';
    case 4: return 'wrong_answer';
    case 5: return 'time_limit';
    case 6: return 'compile_error';
    case 7: case 8: case 9: case 10: case 11: case 12:
      return (result.memory ?? 0) >= limit ? 'memory_limit' : 'runtime_error';
    // Judge0 internal error, execution format error, or unknown status.
    default: return 'infra_error';
  }
}

function inspect(results: Result[], tests: Case[], task: Task): Outcome {
  const statuses = results.map((result, i) => verdict(result, tests[i].output, task.problem.memoryKb));
  if (statuses.includes('infra_error')) return { verdict: 'infra_error' };
  const firstFailure = statuses.findIndex(status => status !== 'accepted' && status !== 'success');
  const outcome = { verdict: statuses[firstFailure < 0 ? 0 : firstFailure] };
  // No compiler, process, case, or diagnostic data from a scored submission
  // may be reflected back to the user, even for failures.
  if (task.kind === 'submit') return outcome;
  const failed = results[firstFailure];
  const error = failed && (decode(failed.compile_output) || decode(failed.stderr));
  const output = results.map((result, i) => {
    const stdout = decode(result.stdout);
    if (task.customInput !== undefined) return stdout;
    return 'Sample ' + (i + 1) + ' · ' + statuses[i].replaceAll('_', ' ') + '\n' + stdout;
  }).join('\n\n');
  return { ...outcome, output: visible(output), ...(error ? { error: visible(error) } : {}) };
}

function selectTests(task: Task): Case[] {
  const { samples, hidden, cpuSeconds, memoryKb } = task.problem;
  if (
    !Object.hasOwn(languageIds, task.language) ||
    !task.source.trim() || Buffer.byteLength(task.source) > 65_536 ||
    !Number.isFinite(cpuSeconds) || cpuSeconds < 0.1 || cpuSeconds > 5 ||
    !Number.isInteger(memoryKb) || memoryKb < 2048 || memoryKb > 256_000
  ) throw new Error('Invalid job');
  if (task.kind === 'run' && task.customInput !== undefined) {
    if (Buffer.byteLength(task.customInput) > 16_384) throw new Error('Oversize input');
    return [{ input: task.customInput }];
  }
  if (task.kind !== 'run' && task.kind !== 'submit') throw new Error('Invalid job kind');
  if (!samples.length || (task.kind === 'submit' && !hidden.length)) throw new Error('Missing cases');
  const tests: Case[] = task.kind === 'run' ? samples : [...samples, ...hidden];
  if (tests.length > 20 || tests.some(test =>
    typeof test.output !== 'string' || Buffer.byteLength(test.input) > 262_144
  )) throw new Error('Invalid cases');
  return tests;
}

async function json(response: Response, limit: number): Promise<unknown> {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Invalid Judge0 response');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Judge0 response too large');
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export class Judge0 {
  private readonly base: string;
  private readonly headers: Record<string, string>;

  constructor(env: NodeJS.ProcessEnv = process.env, private readonly request = fetch) {
    const url = URL.parse(env.JUDGE0_URL ?? '');
    const secret = env.JUDGE0_TOKEN?.trim();
    if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('TLS verification is required');
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !secret) {
      throw new Error('Configure JUDGE0_URL (private HTTPS endpoint) and JUDGE0_TOKEN');
    }
    this.base = url.href.replace(/\/+$/, '');
    this.headers = { 'Content-Type': 'application/json', 'X-Auth-Token': secret };
    const user = env.JUDGE0_AUTHORIZATION?.trim();
    if (user) this.headers['X-Auth-User'] = user;
  }

  private async send(path: string, signal: AbortSignal, body?: string, limit = 65_536) {
    const response = await this.request(this.base + path, {
      method: body ? 'POST' : 'GET',
      headers: this.headers,
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
      redirect: 'error',
      cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      throw new Error('unauthorized');
    }
    return json(response, limit);
  }

  async healthy(): Promise<boolean> {
    return await this.probe() === 'ready';
  }

  async probe() {
    try {
      const signal = AbortSignal.timeout(4_000);
      const [config, languages, workers] = await Promise.all([
        this.send('/config_info', signal), this.send('/languages', signal), this.send('/workers', signal),
      ]);
      const limits = z.object({
        enable_network: z.literal(false),
        allow_enable_network: z.literal(false),
        maintenance_mode: z.literal(false),
        enable_batched_submissions: z.literal(true),
        max_submission_batch_size: z.number().min(8),
        max_memory_limit: z.number().min(131_072),
        max_cpu_time_limit: z.number().min(2),
        max_wall_time_limit: z.number().min(5),
      }).safeParse(config);
      if (!limits.success) return 'unsafe_or_incompatible_config';
      const active = z.array(z.object({ id: z.number(), name: z.string() })).parse(languages);
      if (!active.some(l => l.id === languageIds.python && l.name.startsWith('Python (3.')) ||
          !active.some(l => l.id === languageIds.cpp && l.name.startsWith('C++ (GCC '))) {
        return 'languages_unavailable';
      }
      return z.array(z.object({ available: z.number(), paused: z.number() })).parse(workers)
        .some(w => w.available > w.paused) ? 'ready' : 'no_judge0_workers';
    } catch (error) {
      if (error instanceof Error && error.message === 'unauthorized') return 'unauthorized';
      if (error instanceof Error && error.name === 'TimeoutError') return 'timeout';
      return 'gateway_unavailable';
    }
  }

  async grade(task: Task): Promise<Outcome> {
    try {
      const tests = selectTests(task);
      const { cpuSeconds, memoryKb } = task.problem;
      const language = languageIds[task.language];
      const source = encode(task.source);
      const submissions = tests.map(test => ({
        language_id: language,
        source_code: source,
        stdin: encode(test.input),
        cpu_time_limit: cpuSeconds,
        cpu_extra_time: 0.25,
        wall_time_limit: cpuSeconds * 2 + 1,
        memory_limit: memoryKb,
        stack_limit: Math.min(memoryKb, 32_768),
        max_processes_and_or_threads: 8,
        max_file_size: 128,
        enable_per_process_and_thread_time_limit: false,
        enable_per_process_and_thread_memory_limit: false,
        enable_network: false,
        redirect_stderr_to_stdout: false,
        number_of_runs: 1,
      }));
      const signal = AbortSignal.timeout(22_000);
      const path = '/submissions/batch?base64_encoded=true';
      const issued = await this.send(path, signal, JSON.stringify({ submissions }));
      const tokens = z.array(ticket).length(tests.length).parse(issued).map(t => t.token);
      if (new Set(tokens).size !== tests.length) throw new Error('Duplicate token');
      const fields = 'token,status_id,language_id,memory,stdout' +
        (task.kind === 'run' ? ',stderr,compile_output' : '');
      const query = path + '&tokens=' + tokens.join(',') + '&fields=' + fields;
      let delay = 200;
      while (!signal.aborted) {
        await pause(delay, undefined, { signal });
        delay = Math.min(900, delay + 150);
        const response = await this.send(query, signal, undefined, 8 * 1024 * 1024);
        const { submissions: data } = z.object({ submissions: z.array(row).length(tests.length) }).parse(response);
        const byToken = new Map(data.map(r => [r.token, r]));
        const ordered = tokens.map(id => {
          const result = byToken.get(id);
          if (!result || result.language_id !== language) throw new Error('Mismatched result');
          return result;
        });
        if (ordered.some(r => r.status_id === 1 || r.status_id === 2)) continue;
        return inspect(ordered, tests, task);
      }
    } catch {
      // Never persist upstream error bodies, tokens, source, or test content in Redis/logs.
    }
    return { verdict: 'infra_error' };
  }
}
