import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type { User } from '@prisma/client';
import { ZodError } from 'zod';
import { problems } from '../bank';

const url = process.env.TEST_DATABASE_URL;
const ranked = { mode: 'ranked', difficulty: 'easy' } as const;
const settings = { difficulty: 'easy', minutes: 15 } as const;

test('PostgreSQL community and moderation', {
  skip: url ? false : 'Set TEST_DATABASE_URL to a local arena_engine_test database',
  timeout: 120_000,
}, async t => {
  const target = new URL(url!);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
  assert.equal(target.pathname, '/arena_engine_test');

  // The emergency pause is global. Give this suite a separate schema with real
  // migrations so it cannot cancel fixtures belonging to concurrent suites.
  const schema = 'community_' + randomUUID().replaceAll('-', '');
  target.searchParams.set('schema', schema);
  const original = process.env;
  const administrator = randomUUID();
  process.env = { ...original, DATABASE_URL: target.href, JUDGE_ENABLED: 'false', ADMIN_CLERK_IDS: administrator };
  const { db, redis, invite } = await import('../core');
  const { judge, available, createLobby, join, snapshot, manage, admit, load } = await import('./matches');
  const { matchmake, queue, friends, friendAction, events, tournament, rankings, history } = await import('../community');
  const { draft, preview, moderate, overview } = await import('../moderation');
  let created = false;
  const friendKeys = new Set<string>();
  t.after(async () => {
    try {
      if (created) await db.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE');
      if (friendKeys.size) await redis.del(...friendKeys);
    } finally {
      redis.disconnect();
      await judge.close();
      await db.$disconnect();
      process.env = original;
    }
  });
  await db.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
  created = true;
  const root = resolve(__dirname, '../..');
  const migration = spawnSync(process.execPath, [
    resolve(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy',
  ], { cwd: root, stdio: 'ignore', timeout: 60_000 });
  assert.equal(migration.status, 0, 'Could not prepare isolated Prisma schema');
  const active = await db.$queryRawUnsafe<{ name: string }[]>('SELECT current_schema() AS name');
  assert.equal(active[0].name, schema);
  t.mock.method(judge, 'ready', async () => true);

  let serial = 0;
  function player(overrides: Partial<User> = {}) {
    const username = 'student_' + ++serial;
    return db.user.create({ data: {
      username, name: username, subject: randomUUID(), verified: true, ...overrides,
    } });
  }
  const admin = await player({ subject: administrator });
  const user = await player();
  const unverified = await player({ verified: false });
  const reason = 'Integration check for audited action';
  const action = (action: string, target: string) => moderate(admin, { action, target, reason });
  const ready = (id: string, u: User) => manage(id, u, 'ready', { ready: true });
  const read = (id: string) => db.match.findUniqueOrThrow({ where: { id } });
  const seed = problems.find(problem => problem.id === 'reserve-lights')!;
  await db.puzzle.create({ data: {
    id: seed.id, slug: seed.id, version: 1, title: seed.title, difficulty: 'easy', data: seed, status: 'published',
  } });
  async function duel() {
    const [a, b] = await Promise.all([player(), player()]);
    const { id } = await createLobby(db, a.id, settings, b.id, 'ranked');
    await Promise.all([ready(id, a), ready(id, b)]);
    assert.equal((await read(id)).status, 'active');
    const pending = await admit(id, a, { key: randomUUID(), source: 'private fixture', language: 'python', kind: 'submit' });
    return { a, b, id, pending };
  }

  await t.test('concurrent joiners pair once and cannot bypass eligibility or rating limits', async () => {
    await assert.rejects(matchmake(unverified, ranked), { status: 403 });
    await assert.rejects(matchmake(user, { ...ranked, rating: 2000 }), ZodError);
    const players = await Promise.all([player(), player(), player(), player()]);
    await Promise.all([...players, players[0], players[2]].map(p => matchmake(p, ranked)));
    const offers = await Promise.all(players.map(p => queue(p)));
    assert.ok(offers.every(o => o.active?.status === 'lobby' && !o.ticket));
    const ids = new Set(offers.map(o => o.active!.id));
    assert.equal(ids.size, 2);
    const rooms = await db.match.findMany({ where: { id: { in: [...ids] } } });
    assert.deepEqual(rooms.flatMap(m => [m.hostId, m.guestId]).sort(), players.map(p => p.id).sort());
    assert.ok(rooms.every(m => m.hostId !== m.guestId && m.mode === 'ranked' && !m.inviteHash));
    assert.equal((await matchmake(players[0], ranked)).id, offers[0].active!.id);
    const room = rooms[0];
    const host = players.find(p => p.id === room.hostId)!;
    const guest = players.find(p => p.id === room.guestId)!;
    await ready(room.id, host);
    await manage(room.id, guest, 'leave', {});
    assert.equal((await queue(host)).ticket?.mode, 'ranked');
    assert.equal((await queue(guest)).ticket, null);
    assert.equal((await queue(host, true)).ticket, null);
    const veteran = await player({ rating: 2100 });
    const newcomer = await player({ rating: 1000 });
    assert.equal((await matchmake(veteran, ranked)).id, null);
    assert.equal((await matchmake(newcomer, ranked)).id, null);
    assert.equal((await matchmake(veteran, { ...ranked, mode: 'casual' })).id, null);
    assert.ok((await matchmake(newcomer, { ...ranked, mode: 'casual' })).id);
  });

  await t.test('friends require consent and have participant-only challenges', async () => {
    const [a, b] = await Promise.all([player(), player()]);
    function request(from: User, to: User, action: string) {
      friendKeys.add('limit:friend:' + from.id);
      return friendAction(from, { username: to.username, action });
    }
    await assert.rejects(friends(unverified), { status: 403 });
    await assert.rejects(request(a, a, 'add'), { status: 404 });
    await assert.rejects(request(a, unverified, 'add'), { status: 404 });
    await request(a, b, 'add');
    await assert.rejects(request(b, a, 'add'), { status: 409 });
    assert.equal((await friends(a))[0].incoming, false);
    assert.equal((await friends(b))[0].incoming, true);
    await assert.rejects(request(a, b, 'accept'), { status: 403 });
    await assert.rejects(request(b, a, 'challenge'), { status: 403 });
    await request(b, a, 'accept');
    const [challenge, duplicate] = await Promise.all([
      request(a, b, 'challenge'), request(a, b, 'challenge'),
    ]);
    assert.ok(challenge.id);
    assert.equal(duplicate.id, challenge.id);
    assert.equal((await request(b, a, 'challenge')).id, challenge.id);
    assert.equal(await db.match.count({ where: { hostId: a.id, guestId: b.id } }), 1);
    assert.equal((await friends(a))[0].challenge, challenge.id);
    assert.equal((await friends(b))[0].challenge, challenge.id);
    assert.deepEqual(await friends(user), []);
    await assert.rejects(snapshot(challenge.id, user), { status: 403 });
    const room = await read(challenge.id);
    assert.equal(room.hostId, a.id);
    assert.equal(room.guestId, b.id);
    assert.equal(room.mode, 'private');
    await manage(room.id, b, 'leave', {});
    assert.equal((await friends(a))[0].challenge, null);
    await request(a, b, 'remove');
    assert.deepEqual(await friends(b), []);
    await assert.rejects(request(a, b, 'challenge'), { status: 404 });
  });

  await t.test('events enforce admin start, unique round-robin pairs, private fixture IDs and scoring', async () => {
    const form = { action: 'create', title: 'Campus Cup', difficulty: 'easy' };
    await assert.rejects(tournament(user, form), { status: 403 });
    const { id } = await tournament(admin, form);
    const enter = (p: User) => tournament(p, { action: 'enter', id });
    const start = (p: User) => tournament(p, { action: 'start', id });
    await assert.rejects(enter(unverified), { status: 403 });
    await assert.rejects(start(admin), { status: 409 });
    const players = await Promise.all([player(), player(), player(), player()]);
    await Promise.all(players.map(enter));
    await enter(user);
    await tournament(user, { id, action: 'withdraw' });
    await assert.rejects(start(user), { status: 403 });
    const launches = await Promise.allSettled([start(admin), start(admin)]);
    assert.equal(launches.filter(r => r.status === 'fulfilled').length, 1);
    assert.ok(launches.some(r => r.status === 'rejected' && r.reason.status === 409));
    await assert.rejects(enter(user), { status: 409 });
    const matches = await db.match.findMany({ where: { eventId: id } });
    assert.equal(matches.length, 6);
    assert.equal(new Set(matches.map(m => [m.hostId, m.guestId].sort().join(':'))).size, 6);
    assert.ok(matches.every(m => m.mode === 'tournament' && m.hostId !== m.guestId && m.inviteHash === null));
    for (const viewer of [undefined, user, admin, ...players]) {
      const [event] = await events(viewer, id);
      assert.equal(event.status, 'running');
      assert.equal(event.fixtures.length, 6);
      assert.equal(event.standings.length, 4);
      const own = matches.filter(m => m.hostId === viewer?.id || m.guestId === viewer?.id);
      assert.deepEqual(event.fixtures.flatMap(f => f.id ? [f.id] : []).sort(), own.map(m => m.id).sort());
      assert.equal(own.length, viewer && players.includes(viewer) ? 3 : 0);
    }
    const match = matches[0];
    await assert.rejects(snapshot(match.id, admin), { status: 403 });
    const a = players.find(p => p.id === match.hostId)!;
    const b = players.find(p => p.id === match.guestId)!;
    await Promise.all([ready(match.id, a), ready(match.id, b)]);
    await manage(match.id, b, 'concede', {});
    const [playing] = await events(user, id);
    assert.equal(playing.standings[0].id, a.id);
    assert.equal(playing.standings[0].points, 3);
    assert.equal(playing.standings.find(row => row.id === b.id)?.points, 0);
    assert.equal((await history(a)).items[0].outcome, 'Win');
    assert.equal((await history(b)).items[0].outcome, 'Loss');
    assert.equal((await history(user)).items.length, 0);
    assert.equal(await db.rating.count({ where: { matchId: match.id } }), 0);
    for (const room of matches.slice(1)) {
      await manage(room.id, players.find(p => p.id === room.hostId)!, 'leave', {});
    }
    const [finished] = await events(user, id);
    assert.equal(finished.status, 'finished');
    assert.equal(finished.standings.reduce((count, row) => count + row.played, 0), 2);
    assert.equal(await db.audit.count({ where: { target: id, actor: admin.id } }), 2);
  });

  await t.test('rankings exclude ineligible accounts and compute verified top-ten college averages', async () => {
    const college = 'Arena College';
    const eligible = { college, games: 10 };
    const entrants = await Promise.all(Array.from({ length: 11 }, (_, i) => player({ ...eligible, rating: 1200 + i })));
    const other = await player({ ...eligible, college: 'Emerging College' });
    const hidden = await Promise.all([
      player({ ...eligible, rating: 2550, banned: true }),
      player({ ...eligible, rating: 2551, visible: false }),
      player({ ...eligible, rating: 2552, verified: false }),
    ]);
    const provisional = await player({ ...eligible, games: 9, rating: 2200 });
    const leaderboard = await rankings();
    assert.equal(leaderboard.players[0].id, provisional.id);
    assert.equal(leaderboard.players.length, 13);
    assert.ok(!hidden.some(u => leaderboard.players.some(row => row.id === u.id)));
    assert.ok(leaderboard.players.every(row => !('subject' in row)));
    const [first, emerging] = leaderboard.colleges;
    assert.equal(first.name, college);
    assert.equal(first.count, 12);
    assert.deepEqual(first.top.map(p => p.id), entrants.slice(1).reverse().map(p => p.id));
    assert.equal(first.score, 1205.5);
    assert.equal(emerging.name, other.college);
    assert.equal(emerging.score, null);
    assert.equal(emerging.count, 1);
  });

  await t.test('publication requires review, preserves immutable versions, and audits successful actions', async () => {
    const problem = { ...seed, id: 'campus-test', version: 1 };
    await assert.rejects(overview(user), { status: 403 });
    await assert.rejects(draft(user, { problem, reason }), { status: 403 });
    await assert.rejects(preview(user, seed.id), { status: 403 });
    await assert.rejects(moderate(user, { action: 'archive', target: seed.id, reason }), { status: 403 });
    await assert.rejects(draft(admin, {
      problem: { ...problem, hidden: Array(3).fill(seed.samples[0]) }, reason,
    }), { status: 400 });
    const one = await draft(admin, { problem, reason });
    assert.equal((await db.puzzle.findUniqueOrThrow({ where: one })).status, 'draft');
    const sample = await preview(admin, one.id);
    assert.equal(sample.title, seed.title);
    assert.ok(!('hidden' in sample) && !('reference' in sample));
    await assert.rejects(action('publish', one.id), { status: 409 });
    await action('review', one.id);
    await action('publish', one.id);
    const two = await draft(admin, { problem: { ...problem, version: 2, title: 'New version' }, reason });
    await action('review', two.id);
    await action('publish', two.id);
    const older = await db.puzzle.findUniqueOrThrow({ where: one });
    assert.equal(older.status, 'archived');
    assert.equal(older.title, seed.title);
    assert.equal((await db.puzzle.findUniqueOrThrow({ where: two })).status, 'published');
    await action('archive', two.id);
    await assert.rejects(action('review', two.id), { status: 409 });
    const audit = await db.audit.findMany({ where: { target: { in: [one.id, two.id] } } });
    assert.equal(audit.length, 7);
    assert.ok(audit.every(r => r.actor === admin.id && r.reason === reason && r.createdAt instanceof Date));
    assert.deepEqual(audit.filter(r => r.target === two.id).map(r => r.action).sort(), ['archive', 'draft', 'publish', 'review']);
  });

  await t.test('bans cancel affected duels, prevent joining or queueing, and reverse independently of reports', async () => {
    const { a, b, id, pending } = await duel();
    const lobby = await createLobby(db, user.id, settings);
    const report = await db.report.create({ data: {
      matchId: id, reporter: b.id, target: a.id, category: 'abuse', details: 'Test incident',
    } });
    assert.equal((await read(id)).status, 'active');
    assert.equal((await overview(admin)).reports[0].resolved, false);
    await assert.rejects(action('ban', admin.id), { status: 403 });
    await assert.rejects(moderate(user, { action: 'ban', target: a.id, reason }), { status: 403 });
    await action('ban', a.id);
    assert.equal((await read(id)).status, 'cancelled');
    assert.equal((await read(lobby.id)).status, 'lobby');
    assert.equal(await load(pending.id), null);
    assert.equal((await db.attempt.findUniqueOrThrow({ where: { id: pending.id } })).verdict, 'infra_error');
    assert.equal(await db.rating.count({ where: { matchId: id } }), 0);
    assert.ok((await overview(admin)).suspended.some(s => s.id === a.id));
    await assert.rejects(matchmake(a, ranked), { status: 403 });
    await assert.rejects(join(a, invite(lobby.id)), { status: 403 });
    await action('resolve', report.id);
    assert.equal((await overview(admin)).reports[0].resolved, true);
    await action('unban', a.id);
    assert.equal(await join(a, invite(lobby.id)), lobby.id);
    assert.equal(await db.audit.count({ where: { target: a.id, actor: admin.id, reason } }), 2);
  });

  await t.test('emergency pause stops pending jobs and active duels, blocks new admissions and resumes', async () => {
    const one = await duel();
    const two = await duel();
    const [a, b] = await Promise.all([player(), player()]);
    const room = await createLobby(db, a.id, settings, b.id);
    await assert.rejects(action('pause', 'other'), { status: 400 });
    await assert.rejects(moderate(user, { action: 'pause', target: 'judge', reason }), { status: 403 });
    assert.equal(await available(), true);
    await action('pause', 'judge');
    const status = await overview(admin);
    assert.equal(status.paused, true);
    assert.equal(status.judgeReady, false);
    assert.equal(status.counts.active, 0);
    assert.equal(status.counts.pending, 0);
    for (const game of [one, two]) {
      assert.equal((await read(game.id)).status, 'cancelled');
      assert.equal(await load(game.pending.id), null);
      assert.equal(await db.rating.count({ where: { matchId: game.id } }), 0);
    }
    await assert.rejects(ready(room.id, a), { status: 503 });
    await assert.rejects(matchmake(a, ranked), { status: 503 });
    await assert.rejects(admit(one.id, one.b, {
      kind: 'submit', key: randomUUID(), language: 'cpp', source: 'closed',
    }), { status: 503 });
    await action('resume', 'judge');
    assert.equal(await available(), true);
    await Promise.all([ready(room.id, a), ready(room.id, b)]);
    assert.equal((await read(room.id)).status, 'active');
    assert.equal((await read(one.id)).status, 'cancelled');
    assert.equal(await db.audit.count({ where: { target: 'judge', actor: admin.id, reason } }), 2);
  });
});
