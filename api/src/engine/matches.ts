import { Match, User, Prisma, Attempt } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  db,
  Tx,
  check,
  profile,
  hash,
  invite,
  judgePaused,
  lock,
  memberOf,
  now,
  participant,
  pending,
  redis,
  serialize,
  settings,
  terminal,
  tokenId,
  update,
} from '../core';
import { decide, delta, eligible } from './rules';
import { Judge, Task, Outcome } from '../judge';
import type { Problem } from '../bank';
export const judge = new Judge();
export async function available() {
  return (await judge.ready()) && !(await judgePaused());
}
export const visibleAttempt = {
  id: true,
  kind: true,
  language: true,
  verdict: true,
  receivedAt: true,
  sequence: true,
  output: true,
  error: true,
};
export function visibleProblem(p: Problem) {
  const {
    id,
    version,
    title,
    difficulty,
    tags,
    statement,
    input,
    output,
    constraints,
    starter,
    samples,
    cpuSeconds,
    memoryKb,
  } = p;
  return {
    id,
    version,
    title,
    difficulty,
    tags,
    statement,
    input,
    output,
    constraints,
    starter,
    samples,
    cpuSeconds,
    memoryKb,
  };
}
export async function snapshot(id: string, u: User) {
  const [m, judgeReady] = await Promise.all([
    db.$transaction(
      (t) =>
        t.match.findFirst({
          where: { id, ...memberOf(u.id) },
          include: {
            host: true,
            guest: true,
            puzzle: true,
            ratings: true,
            attempts: { select: { ...visibleAttempt, userId: true }, orderBy: { sequence: 'asc' } },
          },
        }),
      { isolationLevel: 'RepeatableRead' },
    ),
    available(),
  ]);
  check(m, 'Only seated players can open this match.', 403);
  const player = async (p: User, ready: boolean) => {
    const attempts = m.attempts.filter((a) => a.userId === p.id && a.kind === 'submit');
    const judging = attempts.some((a) => pending.includes(a.verdict));
    const progress = terminal.includes(m.status)
      ? 'finished'
      : judging
        ? 'judging'
        : m.status === 'lobby'
          ? ready
            ? 'ready'
            : 'waiting'
          : 'working';
    const online = !!(await redis.zcount('online:' + id + ':' + p.id, Date.now(), '+inf'));
    return {
      ...profile(p),
      ready,
      online,
      progress,
      attempts: attempts.filter((a) => a.verdict !== 'infra_error').length,
      delta: m.ratings.find((r) => r.userId === p.id)?.delta ?? null,
    };
  };
  const {
    version,
    status,
    mode,
    difficulty,
    minutes,
    expiresAt,
    startAt,
    deadlineAt,
    winnerId,
    reason,
    solveMs,
    rematchBy,
    rematchExpires,
    rematchId,
  } = m;
  // Match starts and deadlines are recorded by PostgreSQL. Use its clock for visibility too.
  const [serverTime, host, guest] = await Promise.all([
    now(db),
    player(m.host, m.hostReady),
    m.guest && player(m.guest, m.guestReady),
  ]);
  return {
    id,
    version,
    status,
    mode,
    difficulty,
    minutes,
    expiresAt,
    startAt,
    deadlineAt,
    winnerId,
    reason,
    solveMs,
    rematchBy,
    rematchExpires,
    rematchId,
    host,
    guest,
    judgeReady,
    meId: u.id,
    language: u.language,
    serverTime,
    problem:
      m.puzzle && startAt && +startAt <= +serverTime
        ? visibleProblem(m.puzzle.data as unknown as Problem)
        : null,
    attempts: m.attempts.filter((a) => a.userId === u.id).map(({ userId: _id, ...a }) => a),
    invite: m.inviteHash && u.id === m.hostId && !m.guestId ? invite(m.id) : null,
    coachEnabled: !!process.env.GEMINI_API_KEY && !u.subject.startsWith('guest:'),
  };
}
export const expires = (seconds = 900) => new Date(Date.now() + seconds * 1000);
export async function createLobby(
  t: Tx,
  hostId: string,
  config: z.infer<typeof settings>,
  guestId?: string,
  mode = 'private',
  extra: { previousId?: string; eventId?: string } = {},
) {
  const id = tokenId();
  return t.match.create({
    data: {
      id,
      hostId,
      guestId,
      ...config,
      mode,
      ...extra,
      inviteHash: guestId ? null : hash(invite(id)),
      expiresAt: expires(['ranked', 'casual'].includes(mode) ? 60 : mode === 'tournament' ? 86400 : 900),
    },
  });
}
export async function canPlay(t: Tx, id: string, exclude?: string) {
  check(
    !(await t.match.findFirst({
      where: {
        ...memberOf(id),
        id: exclude ? { not: exclude } : undefined,
        status: { in: ['active', 'finalizing'] },
      },
    })),
    'Finish your current duel first.',
    409,
  );
  check(await t.user.findFirst({ where: { id, banned: false } }), 'Player unavailable.');
}
export async function join(u: User, token: string) {
  return db.$transaction(async (t) => {
    const existing = await t.match.findFirst({
      where: { OR: [{ inviteHash: hash(token) }, { id: token, ...memberOf(u.id) }] },
      select: { id: true },
    });
    check(existing, 'Invite invalid or expired.', 404);
    const m = await lock(t, existing.id);
    if (participant(m, u.id)) return m.id;
    check(m.status === 'lobby' && m.expiresAt > (await now(t)), 'Invite expired.', 410);
    check(!m.guestId, 'Room already full.', 409);
    await canPlay(t, u.id);
    await update(t, m.id, { guestId: u.id });
    return m.id;
  });
}
async function choose(t: Tx, m: Match) {
  const recent = await t.match.findMany({
    where: { OR: [...memberOf(m.hostId).OR, ...memberOf(m.guestId!).OR], puzzleId: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { puzzleId: true },
  });
  const options = await t.puzzle.findMany({
    where: { difficulty: m.difficulty, status: 'published' },
    select: { id: true },
  });
  const fresh = options.filter((p) => !recent.some((r) => r.puzzleId === p.id));
  const list = fresh.length ? fresh : options;
  check(list.length, 'No reviewed problem for this difficulty.', 503);
  return list[randomInt(list.length)].id;
}
export async function requeue(t: Tx, m: Match, leaving?: string) {
  if (!['casual', 'ranked'].includes(m.mode)) return;
  for (const id of [m.hostReady && m.hostId, m.guestReady && m.guestId]) {
    if (!id || id === leaving) continue;
    const user = await t.user.findFirst({ where: { id, banned: false } });
    if (user)
      await t.ticket.upsert({
        where: { userId: id },
        create: {
          userId: id,
          rating: user.rating,
          difficulty: m.difficulty,
          mode: m.mode,
          expiresAt: expires(45),
        },
        update: {},
      });
  }
}
export async function manage(id: string, u: User, action: string, body: unknown) {
  const confirmation =
    action === 'ready' ? settings.partial().extend({ ready: z.boolean() }).strict().parse(body) : null;
  const ready = !!confirmation?.ready;
  if (ready) check(await available(), 'The isolated judge is offline.', 503);
  return db.$transaction(async (t) => {
    await serialize(t);
    const m = await lock(t, id);
    check(participant(m, u.id));
    const host = m.hostId === u.id;
    const time = await now(t);
    if (action === 'rematch') {
      check(terminal.includes(m.status) && m.guestId && m.startAt, 'Rematch unavailable.', 409);
      if (m.rematchId) return;
      if (!m.rematchBy || !m.rematchExpires || m.rematchExpires <= time) {
        await update(t, id, { rematchBy: u.id, rematchExpires: expires(120) });
      } else if (m.rematchBy !== u.id) {
        await canPlay(t, m.hostId);
        await canPlay(t, m.guestId);
        const next = await createLobby(
          t,
          m.hostId,
          { difficulty: m.difficulty as 'easy' | 'medium', minutes: m.minutes as 10 | 15 | 20 },
          m.guestId,
          'private',
          { previousId: id },
        );
        await update(t, id, { rematchId: next.id });
      }
      return;
    }
    if (action === 'concede') {
      check(m.status === 'active' && eligible(m, time), 'Match is no longer active.', 409);
      await settle(t, await update(t, id, { concededBy: u.id, freezeAt: time, status: 'finalizing' }), time);
      return;
    }
    if (action === 'ready' && m.status === 'active') return;
    check(m.status === 'lobby' && m.expiresAt > time, 'Lobby closed or expired.', 410);
    if (action === 'settings') {
      check(host && m.mode === 'private');
      await update(t, id, { ...settings.parse(body), hostReady: false, guestReady: false });
      return;
    }
    if (action === 'leave') {
      await requeue(t, m, u.id);
      await update(t, id, { status: 'cancelled', reason: 'A player left the lobby.' });
      return;
    }
    check(action === 'ready', 'Unknown action.', 404);
    if (ready)
      check(
        (!confirmation?.difficulty || confirmation.difficulty === m.difficulty) &&
          (!confirmation?.minutes || confirmation.minutes === m.minutes),
        'Settings changed. Confirm the new rules.',
        409,
      );
    const flags = { hostReady: host ? ready : m.hostReady, guestReady: host ? m.guestReady : ready };
    if (flags.hostReady && flags.guestReady && m.guestId) {
      await canPlay(t, m.hostId, id);
      await canPlay(t, m.guestId, id);
      if (m.mode === 'ranked')
        check(
          (await t.user.count({ where: { id: { in: [m.hostId, m.guestId] }, verified: true } })) === 2,
          'Verification required.',
        );
      check(!(await judgePaused(t)), 'Judging paused.', 503);
      const puzzleId = await choose(t, m);
      await t.ticket.deleteMany({ where: { userId: { in: [m.hostId, m.guestId] } } });
      const startAt = await now(t);
      await update(t, id, {
        ...flags,
        puzzleId,
        status: 'active',
        startAt,
        deadlineAt: new Date(+startAt + 60000 * m.minutes),
      });
    } else await update(t, id, flags);
  });
}
export async function settle(t: Tx, m: Match, time: Date) {
  if (!['active', 'finalizing'].includes(m.status)) return;
  const rows = await t.attempt.findMany({
    where: { matchId: m.id, kind: 'submit' },
    select: { verdict: true, sequence: true, userId: true, kind: true, receivedAt: true },
  });
  const decision = decide(m, rows, time);
  if (!decision || (m.status === 'finalizing' && decision.status === 'finalizing')) return;
  if (m.mode === 'ranked' && decision.status === 'completed') {
    const users = await t.$queryRaw<
      User[]
    >`SELECT * FROM "User" WHERE id IN (${m.hostId},${m.guestId}) ORDER BY id FOR UPDATE`;
    const a = users.find((p) => p.id === m.hostId),
      b = users.find((p) => p.id === m.guestId);
    if (!a || !b || !a.verified || !b.verified || a.banned || b.banned) {
      await cancel(t, m, 'A player became ineligible.');
      return;
    }
    const score = decision.winnerId === null ? 0.5 : decision.winnerId === a.id ? 1 : 0;
    const change = delta(a.rating, b.rating, a.games, b.games, score);
    for (const user of [a, b]) {
      const diff = user.id === a.id ? change : -change;
      await t.rating.create({ data: { userId: user.id, matchId: m.id, before: user.rating, delta: diff } });
      await t.user.update({
        where: { id: user.id },
        data: { rating: { increment: diff }, games: { increment: 1 } },
      });
    }
  }
  await update(t, m.id, decision);
  if (terminal.includes(decision.status)) await stopPending(t, m.id);
}
async function stopPending(t: Tx, matchId: string) {
  await t.attempt.updateMany({
    where: { matchId, verdict: { in: pending } },
    data: { verdict: 'infra_error', error: 'Judging stopped after match closure.', finishedAt: new Date() },
  });
}
export async function cancel(t: Tx, m: Match, reason: string) {
  if (terminal.includes(m.status)) return;
  await update(t, m.id, { status: 'cancelled', reason });
  await stopPending(t, m.id);
}
const bounded = (size: number) =>
  z
    .string()
    .max(size)
    .refine((s) => Buffer.byteLength(s) <= size && !s.includes('\0'));
const submission = z
  .object({
    kind: z.enum(['run', 'submit']),
    language: z.enum(['cpp', 'python']),
    source: bounded(65536).refine((s) => s.trim().length > 0),
    customInput: bounded(16384).optional(),
    key: z.string().uuid(),
  })
  .strict();
export async function admit(id: string, u: User, body: unknown) {
  const req = submission.parse(body);
  check(req.kind === 'run' || req.customInput === undefined, 'Official submissions use fixed tests.', 400);
  const enabled = await judge.ready();
  return db.$transaction(async (t) => {
    const m = await lock(t, id);
    check(participant(m, u.id));
    const userId = u.id;
    const duplicate = await t.attempt.findUnique({
      where: { matchId_userId_key: { matchId: id, userId, key: req.key } },
      select: visibleAttempt,
    });
    if (duplicate) return duplicate;
    check(enabled && !(await judgePaused(t)), 'Judge temporarily offline.', 503);
    const last = await t.attempt.findFirst({
      where: { matchId: id, userId, kind: req.kind },
      orderBy: { sequence: 'desc' },
    });
    check(!last || !pending.includes(last.verdict), 'Already judging your code.', 409);
    const latest = await t.attempt.findFirst({
      where: { matchId: id },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    const time = await now(t);
    check(m.status === 'active' && eligible(m, time), 'Submissions closed.', 409);
    check(
      !last ||
        last.verdict === 'infra_error' ||
        +time - +last.receivedAt >= (req.kind === 'run' ? 3000 : 5000),
      'Please wait before retrying.',
      429,
    );
    const row = await t.attempt.create({
      data: { ...req, matchId: id, userId, receivedAt: time, sequence: (latest?.sequence || 0) + 1 },
      select: visibleAttempt,
    });
    await update(t, id);
    return row;
  });
}
async function processAttempt<T>(
  id: string,
  handler: (t: Tx, m: Match, a: Attempt) => Promise<T>,
): Promise<T | null> {
  return db.$transaction(async (t) => {
    const ref = await t.attempt.findUnique({ where: { id }, select: { matchId: true } });
    if (!ref) return null;
    const m = await lock(t, ref.matchId);
    const a = await t.attempt.findUnique({ where: { id } });
    if (!a || !pending.includes(a.verdict) || terminal.includes(m.status)) return null;
    return handler(t, m, a);
  });
}
export async function load(id: string): Promise<Task | null> {
  return processAttempt(id, async (t, m, a) => {
    if ((await judgePaused(t)) || !a.source) return null;
    const item = await t.puzzle.findUniqueOrThrow({ where: { id: m.puzzleId! } });
    if (a.verdict === 'queued') {
      await t.attempt.update({ where: { id }, data: { verdict: 'running' } });
      await update(t, m.id);
    }
    return {
      id,
      kind: a.kind as Task['kind'],
      language: a.language as Task['language'],
      source: a.source,
      customInput: a.customInput ?? undefined,
      problem: item.data as unknown as Problem,
    };
  });
}
export async function finish(id: string, outcome: Outcome) {
  await processAttempt(id, async (t, m, a) => {
    const time = await now(t);
    if (+time >= Math.min(+(m.freezeAt ?? m.deadlineAt!), +m.deadlineAt!) + 60000) {
      await settle(t, m, time);
      return;
    }
    await t.attempt.update({
      where: { id },
      data: {
        verdict: outcome.verdict,
        finishedAt: time,
        output: a.kind === 'run' ? outcome.output?.slice(0, 16384) : null,
        error: a.kind === 'run' || outcome.verdict === 'compile_error' ? outcome.error?.slice(0, 4096) : null,
      },
    });
    await update(t, m.id);
    if (a.kind === 'submit') await settle(t, m, time);
  });
}
export async function recover() {
  const due = await db.match.findMany({
    where: {
      OR: [
        { status: 'active', deadlineAt: { lte: new Date() } },
        { status: 'finalizing' },
        { status: 'lobby', expiresAt: { lte: new Date() } },
      ],
    },
    select: { id: true },
    take: 100,
  });
  for (const { id } of due)
    await db.$transaction(async (t) => {
      const m = await lock(t, id);
      const time = await now(t);
      if (m.status === 'lobby' && m.expiresAt <= time) {
        await requeue(t, m);
        await cancel(t, m, 'The lobby expired.');
      } else await settle(t, m, time);
    });
}
export async function dispatch() {
  const items = await db.attempt.findMany({
    where: { verdict: { in: pending } },
    select: { id: true, kind: true, receivedAt: true },
    orderBy: { receivedAt: 'asc' },
    take: 200,
  });
  await Promise.all(
    items.map(async (item) => {
      if (Date.now() - +item.receivedAt > 90000) return finish(item.id, { verdict: 'infra_error' });
      if (judge.enabled()) await judge.enqueue(item.id, item.kind as Task['kind']);
    }),
  );
}
export type MatchPatch = Prisma.MatchUncheckedUpdateInput;
