import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { Redis } from 'ioredis';
import { Judge, type Outcome, type Task } from '.';
import { Judge0 } from './judge0';

const env = { JUDGE0_URL: 'https://judge.invalid', JUDGE0_TOKEN: 'local-test' };
const encode = (s: string) => Buffer.from(s).toString('base64');
const tickets = [{ token: randomUUID() }, { token: randomUUID() }];
const task: Task = {
  id: randomUUID(), kind: 'submit', language: 'python', source: 'private source',
  problem: {
    id: 'fixture', version: 1, title: 'Fixture', difficulty: 'easy', tags: [], statement: '',
    input: '', output: '', constraints: [], starter: { cpp: '', python: '' },
    samples: [{ input: 'public', output: '1 2\n' }],
    hidden: [{ input: 'secret', output: '3' }],
    reference: 'do not send', cpuSeconds: 2, memoryKb: 131_072,
  },
};

function response(i: number, extra: Record<string, unknown> = {}) {
  return {
    ...tickets[i], language_id: 71, status_id: 3, memory: 110,
    stdout: encode(i === 0 ? '   1\r\n\t2 ' : '3\n'), ...extra,
  };
}

const config = {
  enable_network: false, allow_enable_network: false, maintenance_mode: false,
  enable_batched_submissions: true, max_submission_batch_size: 20,
  max_memory_limit: 256000, max_cpu_time_limit: 10, max_wall_time_limit: 10,
};
function probe(path: string, overrides = {}) {
  if (path === '/config_info') return Response.json({ ...config, ...overrides });
  if (path === '/languages') return Response.json([
    { id: 71, name: 'Python (3.8.1)' }, { id: 54, name: 'C++ (GCC 9.2.0)' },
  ]);
  if (path === '/workers') return Response.json([{ available: 2, paused: 0 }]);
  throw new Error('Unexpected probe');
}

test('only authenticated HTTPS endpoints are valid and health fails closed on unsafe or absent config', async () => {
  for (const url of ['http://judge.invalid', 'https://user@judge.invalid', 'https://judge.invalid?a=1', '']) {
    assert.throws(() => new Judge0({ ...env, JUDGE0_URL: url }));
  }
  assert.throws(() => new Judge0({ ...env, JUDGE0_TOKEN: '' }));
  for (const overrides of [{}, { enable_network: true }, { allow_enable_network: true },
    { enable_network: undefined }, { maintenance_mode: true }, { max_submission_batch_size: 1 }]) {
    const gateway = new Judge0(env, async url => probe(new URL(String(url)).pathname, overrides));
    assert.equal(await gateway.healthy(), Object.keys(overrides).length === 0);
  }
  assert.equal(await new Judge0(env, async () => Response.error()).healthy(), false);
});

test('probe distinguishes credentials, timeout, unsafe settings and missing capacity', async () => {
  const gateway = new Judge0({ ...env, JUDGE0_AUTHORIZATION: 'fixture-user' }, async (url, options) => {
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('X-Auth-User'), 'fixture-user');
    assert.equal(headers.get('X-Auth-Token'), env.JUDGE0_TOKEN);
    assert.ok(options?.signal);
    assert.equal(options.redirect, 'error');
    return String(url).endsWith('/workers') ? Response.json([]) : probe(new URL(String(url)).pathname);
  });
  assert.equal(await gateway.probe(), 'no_judge0_workers');
  for (const status of [401, 403]) {
    assert.equal(await new Judge0(env, async () => new Response(null, { status })).probe(), 'unauthorized');
  }
  assert.equal(await new Judge0(env, async () => { throw new DOMException('', 'TimeoutError'); }).probe(), 'timeout');
  assert.equal(await new Judge0(env, async url =>
    probe(new URL(String(url)).pathname, { allow_enable_network: true })).probe(), 'unsafe_or_incompatible_config');
});

test('official batches pin limits, send no expected values, and handle pending + reordered results', async () => {
  let polls = 0;
  const gateway = new Judge0(env, async (url, options) => {
    assert.equal(options?.redirect, 'error');
    assert.equal(new Headers(options?.headers).get('X-Auth-Token'), env.JUDGE0_TOKEN);
    assert.equal(String(url).startsWith(env.JUDGE0_URL + '/submissions/batch?base64_encoded=true'), true);
    if (options?.method === 'POST') {
      const { submissions } = JSON.parse(String(options.body));
      assert.equal(submissions.length, 2);
      for (const [i, row] of submissions.entries()) {
        assert.equal(row.language_id, 71);
        assert.equal(row.source_code, encode(task.source));
        assert.equal(row.stdin, encode(i === 0 ? 'public' : 'secret'));
        assert.equal('expected_output' in row, false);
        assert.equal('reference' in row, false);
        assert.equal('callback_url' in row, false);
        assert.equal('compiler_options' in row, false);
        assert.equal(row.enable_network, false);
        assert.equal(row.cpu_time_limit, 2);
        assert.equal(row.memory_limit, 131072);
        assert.equal(row.max_processes_and_or_threads, 8);
        assert.equal(row.max_file_size, 128);
      }
      return Response.json(tickets);
    }
    polls++;
    assert.equal(String(url).includes('stderr'), false);
    return Response.json({ submissions: [
      response(1, { status_id: polls === 1 ? 1 : 3 }), response(0),
    ] });
  });
  assert.deepEqual(await gateway.grade(task), { verdict: 'accepted' });
  assert.equal(polls, 2);
});

test('official verdicts never echo hidden output, errors, or prompts, including hostile responses', async () => {
  const cases: [number, string, Outcome['verdict'], number?][] = [
    [3, encode('secret'), 'wrong_answer'], [3, encode('3') + '@', 'infra_error'],
    [4, '', 'wrong_answer'], [5, '', 'time_limit'], [6, '', 'compile_error'],
    [7, '', 'runtime_error'], [9, '', 'memory_limit', 131072], [12, '', 'runtime_error'],
    [13, '', 'infra_error'], [14, '', 'infra_error'], [887, '', 'infra_error'],
  ];
  await Promise.all(cases.map(async ([status_id, stdout, verdict, memory = 99]) => {
    const gateway = new Judge0(env, async (_, options) => options?.method === 'POST'
      ? Response.json(tickets)
      : Response.json({ submissions: [response(0), response(1, {
        memory, stdout, status_id, stderr: encode('secret'), compile_output: encode('secret'),
      })] }));
    assert.deepEqual(await gateway.grade(task), { verdict });
  }));
});

test('missing, duplicate, cross-language and foreign tickets or invalid upstream data cannot decide an outcome', async () => {
  const cases = [
    [response(0)], [response(1), response(1)],
    [response(0), response(1, { language_id: 54 })],
    [response(0), response(1, { token: randomUUID() })],
    [response(0), response(1, { stdout: undefined })],
    [null, null],
  ];
  await Promise.all(cases.map(async submissions => {
    const gateway = new Judge0(env, async (_, options) => options?.method === 'POST'
      ? Response.json(tickets) : Response.json({ submissions }));
    assert.deepEqual(await gateway.grade(task), { verdict: 'infra_error' });
  }));
  for (const response of [
    Response.json([tickets[0], tickets[0]]),
    Response.json([{ error: 'upstream private information' }]),
    new Response('private body', { status: 503 }), new Response('s'.repeat(65_537)),
  ]) {
    assert.deepEqual(await new Judge0(env, async () => response).grade(task), { verdict: 'infra_error' });
  }
});

test('runs support samples, bounded diagnostics and explicitly blank custom input, never hidden input', async () => {
  const scenarios: [string | undefined, number, string, Outcome['verdict']][] = [
    [undefined, 3, '1 2', 'accepted'], [undefined, 3, 'wrong', 'wrong_answer'],
    ['', 3, 'custom result', 'success'], ['3 4', 6, '', 'compile_error'],
    ['public', 3, '\0' + '🙂'.repeat(5000), 'success'],
  ];
  await Promise.all(scenarios.map(async ([customInput, status_id, stdout, verdict]) => {
    const gateway = new Judge0(env, async (_, options) => {
      if (options?.method === 'POST') {
        const { submissions } = JSON.parse(String(options.body));
        assert.equal(submissions.length, 1);
        assert.equal(submissions[0].stdin, encode(customInput ?? 'public'));
        assert.equal(submissions[0].language_id, 54);
        return Response.json([tickets[0]]);
      }
      return Response.json({ submissions: [response(0, {
        language_id: 54, status_id, stdout: encode(stdout),
        compile_output: status_id === 6 ? encode('Compile error '.repeat(2000)) : null,
      })] });
    });
    const result = await gateway.grade({ ...task, language: 'cpp', kind: 'run', customInput });
    assert.equal(result.verdict, verdict);
    assert.ok(Buffer.byteLength(result.output ?? '') <= 8192);
    assert.ok(!result.output?.includes('\0'));
    if (customInput === '') assert.equal(result.output, 'custom result');
    if (status_id === 6) {
      assert.ok(result.error && result.error.startsWith('Compile error'));
      assert.ok(Buffer.byteLength(result.error) <= 8192);
    }
  }));
});

test('invalid tasks do not reach Judge0', async () => {
  let requests = 0;
  const gateway = new Judge0(env, async () => { requests++; return Response.error(); });
  const failures: Task[] = [
    { ...task, language: 'toString' as Task['language'] }, { ...task, source: ' ' },
    { ...task, source: 'a'.repeat(65_537) },
    { ...task, kind: 'run', customInput: '🙂'.repeat(4097) },
    { ...task, problem: { ...task.problem, hidden: [] } },
    { ...task, problem: { ...task.problem, cpuSeconds: -1 } },
  ];
  for (const invalid of failures) assert.deepEqual(await gateway.grade(invalid), { verdict: 'infra_error' });
  assert.equal(requests, 0);
});

test('judging is opt-in and disabled by default', async t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, REDIS_URL: 'redis://localhost:6379', JUDGE_ENABLED: 'false' };
  const judge = new Judge();
  assert.equal(judge.enabled(), false);
  assert.equal(await judge.ready(), false);
  await assert.rejects(judge.enqueue(task.id, 'submit'));
  assert.throws(() => judge.start(async () => task, async () => {}));
  await judge.close();
});

const redisURL = process.env.JUDGE_TEST_REDIS_URL;
test('BullMQ and Redis deliver repeated outbox IDs once, retry 503 and store only the ID', {
  skip: redisURL ? false : 'Provide a dedicated local JUDGE_TEST_REDIS_URL to test the queue',
  timeout: 18_000,
}, async t => {
  assert.match(redisURL!, /^redis:\/\/127\.0\.0\.1:\d+\/(?:[1-9]|1[0-5])$/);
  const original = process.env;
  process.env = { ...original, ...env, REDIS_URL: redisURL, JUDGE_ENABLED: 'true', JUDGE_CONCURRENCY: '1' };
  const redis = new Redis(redisURL!);
  const producer = new Judge();
  const consumer = new Judge();
  const key = 'bull:algoarena-judge-v1:grade-' + task.id;
  t.after(async () => {
    process.env = original;
    await consumer.close();
    await producer.close();
    redis.disconnect();
  });
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const path = new URL(url).pathname;
    if (path !== '/submissions/batch') return probe(path);
    if (options.method === 'POST') {
      attempts++;
      if (attempts === 1) return new Response('', { status: 503 });
      return Response.json(tickets);
    }
    return Response.json({ submissions: [response(0), response(1)] });
  });
  const outcomes: Outcome[] = [];
  await Promise.all(Array.from({ length: 10 }, () => producer.enqueue(task.id, 'submit')));
  assert.deepEqual(JSON.parse((await redis.hget(key, 'data'))!), { id: task.id });
  consumer.start(async id => id === task.id ? task : null, async (_, outcome) => { outcomes.push(outcome); });
  for (let i = 0; i < 100 && outcomes.length === 0; i++) await pause(100);
  assert.equal(await producer.ready(), true);
  await producer.enqueue(task.id, 'submit');
  await pause(100);
  assert.equal(attempts, 2);
  assert.deepEqual(outcomes, [{ verdict: 'accepted' }]);
});
