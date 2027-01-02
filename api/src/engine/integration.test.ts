import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { User } from '@prisma/client';
import { ZodError } from 'zod';
import { problems } from '../bank';

const url = process.env.TEST_DATABASE_URL;
const settings = { difficulty: 'easy', minutes: 15 } as const;

function request(kind: 'run' | 'submit' = 'submit') {
  return { kind, key: randomUUID(), source: 'private-' + randomUUID(), language: 'python' };
}

test('PostgreSQL duel transactions', {
  skip: url ? false : 'Set TEST_DATABASE_URL to an isolated arena_engine_test database',
  timeout: 60_000,
}, async t => {
  const target = new URL(url!);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
  assert.equal(target.pathname, '/arena_engine_test');
  const original = process.env;
  process.env = { ...original, DATABASE_URL: url, JUDGE_ENABLED: 'false' };
  const { db, redis, invite, lock, now } = await import('../core');
  const { judge, createLobby, snapshot, join, manage, admit, load, finish, settle } = await import('./matches');
  // No HTTP runner, background dispatcher or competing server uses this database.
  // Only admission readiness is stubbed. Verdict order is driven explicitly below.
  t.mock.method(judge, 'ready', async () => true);

  const prefix = 'duel-test-' + randomUUID();
  let serial = 0;
  t.after(async () => {
    try {
      const accounts = await db.user.findMany({ where: { subject: { startsWith: prefix } }, select: { id: true } });
      const userId = { in: accounts.map(row => row.id) };
      const rooms = await db.match.findMany({ where: { hostId: userId }, select: { id: true } });
      const matchId = { in: rooms.map(row => row.id) };
      await db.$transaction([
        db.feedback.deleteMany({ where: { matchId } }),
        db.attempt.deleteMany({ where: { matchId } }),
        db.rating.deleteMany({ where: { matchId } }),
        db.notice.deleteMany({ where: { matchId } }),
        db.ticket.deleteMany({ where: { userId } }),
        db.match.deleteMany({ where: { id: matchId } }),
        db.user.deleteMany({ where: { id: userId } }),
        db.puzzle.deleteMany({ where: { id: { startsWith: prefix } } }),
      ]);
    } finally {
      redis.disconnect();
      await judge.close();
      await db.$disconnect();
      process.env = original;
    }
  });

  for (const fixture of problems.filter(p => p.difficulty === 'easy').slice(0, 2)) {
    const slug = prefix + '-' + fixture.id;
    await db.puzzle.create({ data: {
      id: slug, slug, version: 1, difficulty: fixture.difficulty, title: fixture.title, status: 'published',
      data: { ...fixture, id: slug, reference: 'PRIVATE_REFERENCE', hidden: [{ input: 'PRIVATE_CASE', output: 'PRIVATE_KEY' }] },
    } });
  }
  const player = (banned = false) => {
    const subject = prefix + '-' + ++serial;
    return db.user.create({ data: { subject, username: subject, name: subject, verified: true, banned } });
  };
  const read = (id: string) => db.match.findUniqueOrThrow({ where: { id } });
  const ready = (id: string, user: User) => manage(id, user, 'ready', { ready: true });
  const resolve = (id: string) => db.$transaction(async tx => settle(tx, await lock(tx, id), await now(tx)));
  async function duel(mode = 'ranked') {
    const [a, b] = await Promise.all([player(), player()]);
    const { id } = await createLobby(db, a.id, settings, b.id, mode);
    await Promise.all([ready(id, a), ready(id, b)]);
    return { id, a, b };
  }

  await t.test('two invite redeemers race for a single seat, spectators cannot see or change match state', async () => {
    const [host, x, y, banned] = await Promise.all([player(), player(), player(), player(true)]);
    const { id } = await createLobby(db, host.id, settings);
    const token = invite(id);
    assert.equal((await snapshot(id, host)).invite, token);
    await assert.rejects(join(banned, token), { status: 403 });
    await assert.rejects(join(x, id), { status: 404 });
    const joins = await Promise.allSettled([join(x, token), join(y, token)]);
    assert.equal(joins.filter(result => result.status === 'fulfilled').length, 1);
    assert.ok(joins.some(result => result.status === 'rejected' && result.reason.status === 409));
    const match = await read(id);
    const [guest, other] = match.guestId === x.id ? [x, y] : [y, x];
    assert.equal(match.guestId, guest.id);
    assert.equal(await join(guest, token), id);
    assert.equal((await snapshot(id, host)).invite, null);
    assert.equal((await snapshot(id, guest)).problem, null);
    await assert.rejects(snapshot(id, other), { status: 403 });
    await assert.rejects(ready(id, other), { status: 403 });
    await assert.rejects(admit(id, other, request()), { status: 403 });
    await assert.rejects(manage(id, guest, 'settings', settings), { status: 403 });
    await ready(id, host);
    await manage(id, host, 'settings', { ...settings, minutes: 10 });
    assert.equal((await read(id)).hostReady, false);
    await Promise.all([ready(id, guest), ready(id, host), ready(id, guest), ready(id, host)]);
    const started = await read(id);
    assert.equal(started.status, 'active');
    assert.equal(+started.deadlineAt! - +started.startAt!, 600_000);
    await Promise.all([ready(id, guest), ready(id, host)]);
    assert.deepEqual(await read(id), started);
    const notices = await db.notice.findMany({ where: { matchId: id }, orderBy: { version: 'asc' } });
    assert.deepEqual(notices.map(n => n.version), Array.from({ length: started.version }, (_, i) => i + 1));
    await assert.rejects(admit(id, other, request()), { status: 403 });
  });

  await t.test('expired links and submissions outside the database time window are refused', async () => {
    const { id, a, b } = await duel('private');
    const dbTime = +(await now(db));
    const later = new Date(dbTime + 60_000);
    await db.match.update({ where: { id }, data: { startAt: later } });
    await assert.rejects(admit(id, a, request()), { status: 409 });
    assert.equal((await snapshot(id, a)).problem, null);
    await db.match.update({ where: { id }, data: { startAt: new Date(dbTime - 61_000), deadlineAt: new Date(dbTime - 100) } });
    await assert.rejects(admit(id, b, request()), { status: 409 });
    assert.equal(await db.attempt.count({ where: { matchId: id } }), 0);
    await Promise.all([resolve(id), resolve(id)]);
    assert.equal((await read(id)).status, 'completed');
    assert.equal((await read(id)).winnerId, null);
    assert.equal(await db.rating.count({ where: { matchId: id } }), 0);
    const lobby = await createLobby(db, a.id, settings);
    await db.match.update({ where: { id: lobby.id }, data: { expiresAt: new Date(0) } });
    await assert.rejects(join(b, invite(lobby.id)), { status: 410 });
  });

  await t.test('a slow API clock cannot hide a started problem', async t => {
    const { id, a } = await duel('private');
    const slowTime = Date.now() - 60_000;
    t.mock.method(Date, 'now', () => slowTime);
    const state = await snapshot(id, a);
    assert.ok(state.startAt && state.serverTime >= state.startAt);
    assert.ok(state.problem);
  });

  await t.test('same-player retries, one in-flight submission, run isolation, and private snapshot filtering', async () => {
    const { id, a, b } = await duel('private');
    const req = request();
    await assert.rejects(admit(id, a, { ...req, verdict: 'accepted' }), ZodError);
    await assert.rejects(admit(id, a, { ...req, source: 'x'.repeat(65_537) }), ZodError);
    await assert.rejects(admit(id, a, { ...req, customInput: 'overwrite' }), { status: 400 });
    const attempts = await Promise.all(Array.from({ length: 6 }, () => admit(id, a, req)));
    const first = attempts[0];
    assert.equal(new Set(attempts.map(row => row.id)).size, 1);
    assert.equal(first.sequence, 1);
    await assert.rejects(admit(id, a, request()), { status: 409 });
    const opposing = await admit(id, b, { ...request(), key: req.key });
    assert.equal(opposing.sequence, 2);
    const job = await load(first.id);
    assert.equal(job?.source, req.source);
    assert.equal(job?.problem.reference, 'PRIVATE_REFERENCE');
    assert.deepEqual(await load(first.id), job);
    const run = await admit(id, a, { ...request('run'), customInput: 'PRIVATE_INPUT' });
    await finish(run.id, { verdict: 'accepted', output: 'PRIVATE_OUTPUT' });
    assert.equal((await read(id)).status, 'active');
    await assert.rejects(admit(id, a, request('run')), { status: 429 });
    const [mine, theirs] = await Promise.all([snapshot(id, a), snapshot(id, b)]);
    assert.deepEqual(mine.problem, theirs.problem);
    assert.ok(mine.problem);
    assert.equal(theirs.host.progress, 'judging');
    assert.deepEqual(theirs.attempts.map(row => row.id), [opposing.id]);
    assert.equal(mine.attempts[1].output, 'PRIVATE_OUTPUT');
    assert.ok(!JSON.stringify(theirs).includes('PRIVATE_OUTPUT'));
    for (const state of [mine, theirs]) {
      const serialized = JSON.stringify(state);
      for (const secret of [req.source, req.key, 'PRIVATE_INPUT', 'PRIVATE_REFERENCE', 'PRIVATE_CASE', 'PRIVATE_KEY', 'hidden']) {
        assert.ok(!serialized.includes(secret));
      }
    }
    await finish(first.id, { verdict: 'wrong_answer', output: 'PRIVATE_KEY' });
    await finish(opposing.id, { verdict: 'accepted' });
    assert.equal((await read(id)).winnerId, b.id);
    assert.equal((await snapshot(id, a)).attempts[0].output, null);
    assert.equal(await db.rating.count({ where: { matchId: id } }), 0);
  });

  await t.test('post-match coaching requires consent and keeps evidence and feedback private', async ctx => {
    const { coach } = await import('../coach');
    const { id, a, b } = await duel('private');
    const consent = { consent: true };
    const review = { strengths: 'Clear loop', improvements: 'Check empty input', complexity: 'Linear time' };
    const previous = process.env;
    process.env = { ...previous, GEMINI_API_KEY: 'fixture', GEMINI_MODEL: 'fixture-model' };
    ctx.after(async () => {
      process.env = previous;
      for (const user of [a, b]) {
        await redis.del('limit:coach:' + user.id, 'limit:analysis:' + id + ':' + user.id);
      }
    });
    const calls: string[] = [];
    ctx.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
      calls.push(String(options.body));
      if (calls.length === 2) return new Response('invalid JSON');
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(review) }] } }] });
    });
    const mine = await admit(id, a, { ...request(), source: 'print(42)\n# me@example.org\n# token=keep-private' });
    const other = await admit(id, b, { ...request(), source: 'OPPONENT_SOURCE' });
    await assert.rejects(coach(a, id, 'POST', consent), { status: 409 });
    await finish(mine.id, { verdict: 'wrong_answer' });
    await finish(other.id, { verdict: 'accepted' });
    await assert.rejects(coach(a, id, 'POST', { consent: false }), ZodError);
    await assert.rejects(coach({ ...a, verified: false }, id, 'POST', consent), { status: 403 });
    await assert.rejects(coach(await player(), id, 'POST', consent), { status: 409 });
    assert.equal(calls.length, 0);
    const saved = await coach(a, id, 'POST', consent);
    const evidence = JSON.parse(JSON.parse(calls[0]).contents[0].parts[0].text);
    assert.match(evidence.code, /print\(42\)/);
    assert.deepEqual(evidence.submissions.map((s: { verdict: string }) => s.verdict), ['wrong_answer']);
    for (const secret of [a.id, b.id, 'OPPONENT_SOURCE', 'PRIVATE_CASE', 'PRIVATE_REFERENCE', 'me@example.org', 'keep-private']) {
      assert.ok(!calls[0].includes(secret));
    }
    assert.ok(saved && typeof saved === 'object' && 'nextProblem' in saved && saved.nextProblem);
    assert.deepEqual(saved, { ...review, nextProblem: saved.nextProblem });
    assert.equal(await coach(b, id, 'GET', undefined), null);
    await coach(b, id, 'DELETE', undefined);
    assert.deepEqual(await coach(a, id, 'GET', undefined), saved);
    assert.deepEqual(await coach(a, id, 'POST', consent), saved);
    assert.equal(calls.length, 1);
    await coach(a, id, 'DELETE', undefined);
    assert.equal(await coach(a, id, 'GET', undefined), null);
    await assert.rejects(coach(b, id, 'POST', consent), {
      status: 503, message: 'The coach could not complete this review.',
    });
    assert.equal(calls.length, 2);
    assert.equal(await coach(b, id, 'GET', undefined), null);
    assert.equal((await read(id)).winnerId, b.id);
  });

  await t.test('earliest correct receipt survives reordered and repeated completion, single Elo ledger, single rematch', async () => {
    const { id, a, b } = await duel();
    const req = request();
    const first = await admit(id, a, req);
    const second = await admit(id, b, request());
    assert.ok(first.sequence < second.sequence);
    await Promise.all([finish(second.id, { verdict: 'accepted' }), finish(second.id, { verdict: 'accepted' })]);
    const frozen = await read(id);
    assert.equal(frozen.status, 'finalizing');
    assert.equal(frozen.winnerId, null);
    assert.equal(await db.rating.count({ where: { matchId: id } }), 0);
    await assert.rejects(admit(id, b, request('run')), { status: 409 });
    await Promise.all([
      finish(first.id, { verdict: 'accepted' }), finish(first.id, { verdict: 'accepted' }),
      resolve(id), resolve(id),
    ]);
    const done = await read(id);
    assert.equal(done.status, 'completed');
    assert.equal(done.winnerId, a.id);
    assert.equal(done.solveMs, +first.receivedAt - +done.startAt!);
    assert.equal((await admit(id, a, req)).id, first.id);
    await finish(first.id, { verdict: 'wrong_answer' });
    await resolve(id);
    assert.deepEqual(await read(id), done);
    const ledger = await db.rating.findMany({ where: { matchId: id } });
    assert.equal(ledger.length, 2);
    for (const [user, delta] of [[a, 16], [b, -16]] as const) {
      assert.equal(ledger.find(row => row.userId === user.id)?.delta, delta);
      const account = await db.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(account.rating, 1200 + delta);
      assert.equal(account.games, 1);
    }
    const rematch = (p: User) => manage(id, p, 'rematch', {});
    await Promise.all([rematch(a), rematch(a)]);
    assert.equal((await read(id)).rematchId, null);
    await db.match.update({ where: { id }, data: { rematchExpires: new Date(0) } });
    await rematch(b);
    assert.equal((await read(id)).rematchId, null);
    await Promise.all([rematch(a), rematch(b), rematch(a)]);
    const next = await db.match.findMany({ where: { previousId: id } });
    assert.equal(next.length, 1);
    assert.equal(next[0].mode, 'private');
    assert.equal(next[0].id, (await read(id)).rematchId);
    await Promise.all([ready(next[0].id, a), ready(next[0].id, b)]);
    assert.notEqual((await read(next[0].id)).puzzleId, done.puzzleId);
  });

  await t.test('unresolved earlier jobs after grace and earlier infrastructure failures cancel without rating', async () => {
    for (const overdue of [false, true]) {
      const { id, a, b } = await duel();
      const first = await admit(id, a, request());
      const second = await admit(id, b, request());
      await finish(second.id, { verdict: 'accepted' });
      if (overdue) {
        await db.match.update({ where: { id }, data: { freezeAt: new Date(+(await now(db)) - 61_000) } });
        await resolve(id);
      } else {
        await finish(first.id, { verdict: 'infra_error' });
      }
      await finish(first.id, { verdict: 'accepted' });
      const final = await read(id);
      assert.equal(final.status, 'cancelled');
      assert.equal(final.winnerId, null);
      assert.equal(await db.rating.count({ where: { matchId: id } }), 0);
      assert.equal(await load(first.id), null);
    }
  });
});
