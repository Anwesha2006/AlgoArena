// Run only after sandbox verification. The real worker consumes an isolated test queue.
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const assert = require('node:assert/strict');
require('dotenv').config({ quiet: true });

async function main() {
  const dbUrl = new URL(process.env.DATABASE_URL);
  assert.equal(dbUrl.host, '127.0.0.1:55432');
  assert.equal(process.env.REDIS_URL, 'redis://127.0.0.1:56379');
  assert.equal(process.env.JUDGE0_URL, 'https://127.0.0.1:9443');
  dbUrl.pathname = '/arena_engine_test';
  process.env.DATABASE_URL = dbUrl.href;
  process.env.REDIS_URL = 'redis://127.0.0.1:56379/14';
  const { Judge0 } = require('./dist/judge/judge0');
  assert.equal(await new Judge0().probe(), 'ready');
  // Set the opt-in only for these test processes, never in the application file.
  process.env.JUDGE_ENABLED = 'true';
  const { db, redis, invite } = require('./dist/core');
  const { judge, available, createLobby, join, manage, admit, dispatch } = require('./dist/engine/matches');
  const { problems } = require('./dist/bank');
  const fixture = problems.find(p => p.id === 'reserve-lights');
  const tag = 'worker-test-' + randomUUID();
  let worker, matchId;
  try {
    await db.$connect();
    if (redis.status !== 'ready') await new Promise(resolve => redis.once('ready', resolve));
    assert.equal(await db.attempt.count(), 0);
    assert.equal(await db.puzzle.count(), 0);
    assert.equal(await available(), false);
    for (const key of ['wait', 'active', 'delayed', 'prioritized', 'paused']) {
      assert.equal(await redis.exists('bull:algoarena-judge-v1:' + key), 0);
    }
    worker = fork('./dist/worker.js', [], { execArgv: [], windowsHide: true });
    for (let i = 0; i < 60 && !(await available()); i++) await sleep(250);
    assert.ok(await available());
    console.log('PASS real worker heartbeat');
    await db.puzzle.create({ data: {
      id: tag, slug: tag, version: 1, difficulty: 'easy', title: tag, status: 'published', data: fixture,
    } });
    const player = suffix => db.user.create({ data: {
      subject: tag + suffix, username: tag + suffix, name: 'Worker fixture',
    } });
    const a = await player('a'), b = await player('b');
    matchId = (await createLobby(db, a.id, { difficulty: 'easy', minutes: 10 })).id;
    await join(b, invite(matchId));
    for (const player of [a, b]) await manage(matchId, player, 'ready', { ready: true });
    console.log('PASS private lobby and both ready actions');
    for (const [user, kind, language, source, expected] of [
      [b, 'run', 'cpp', 'int main() {', 'compile_error'],
      [b, 'submit', 'python', 'print(-1)', 'wrong_answer'],
      [a, 'submit', 'python', fixture.reference, 'accepted'],
    ]) {
      const job = await admit(matchId, user, { key: randomUUID(), kind, language, source });
      await dispatch();
      const deadline = Date.now() + 56000;
      let row;
      do {
        await sleep(300);
        row = await db.attempt.findUniqueOrThrow({ where: { id: job.id } });
      } while (!row.finishedAt && Date.now() < deadline);
      assert.equal(row.verdict, expected);
      console.log('PASS queued', language, row.verdict);
    }
    const match = await db.match.findUniqueOrThrow({ where: { id: matchId } });
    assert.equal(match.winnerId, a.id);
    assert.equal(match.status, 'completed');
    console.log('PASS final adjudication');
  } finally {
    worker?.kill();
    await judge.close();
    redis.disconnect();
    if (matchId) {
      await db.attempt.deleteMany({ where: { matchId } });
      await db.notice.deleteMany({ where: { matchId } });
      await db.match.deleteMany({ where: { id: matchId } });
    }
    await db.user.deleteMany({ where: { subject: { in: [tag + 'a', tag + 'b'] } } });
    await db.puzzle.deleteMany({ where: { id: tag } });
    await db.$disconnect();
  }
}

main().catch(() => {
  console.error('Queue test failed. Check the isolated database, Redis partition and worker.');
  process.exitCode = 1;
});
