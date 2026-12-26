import { User } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  check,
  db,
  difficulty,
  ident,
  memberOf,
  publicFields,
  serialize,
  terminal,
  verified,
  Tx,
  admin,
  limit,
} from './core';
import { available, canPlay, createLobby, expires } from './engine/matches';

const modes = ['ranked', 'casual'];
const offered = (id: string) => ({
  ...memberOf(id),
  mode: { in: modes },
  status: 'lobby',
  expiresAt: { gt: new Date() },
});
export async function matchmake(u: User, body: unknown) {
  const input = z
    .object({ mode: z.enum(['casual', 'ranked']), difficulty })
    .strict()
    .parse(body);
  if (input.mode === 'ranked') verified(u);
  check(await available(), 'Matchmaking is paused while the judge is offline.', 503);
  return db.$transaction(async (t) => {
    await serialize(t);
    await canPlay(t, u.id);
    const active = await t.match.findFirst({ where: offered(u.id) });
    if (active) return { id: active.id };
    const now = new Date();
    const existing = await t.ticket.findUnique({ where: { userId: u.id } });
    const start =
      existing &&
      existing.expiresAt > now &&
      existing.mode === input.mode &&
      existing.difficulty === input.difficulty
        ? existing.createdAt
        : now;
    const candidates = await t.ticket.findMany({
      where: { ...input, userId: { not: u.id }, expiresAt: { gt: now } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    const compatible = candidates.filter(
      (p) =>
        input.mode === 'casual' ||
        Math.abs(p.rating - u.rating) <=
          150 + 50 * Math.floor((+now - Math.min(+p.createdAt, +start)) / 15000),
    );
    while (compatible.length) {
      const other = compatible.splice(randomInt(compatible.length), 1)[0];
      const player = await t.user.findFirst({
        where: { id: other.userId, banned: false, verified: input.mode === 'ranked' ? true : undefined },
      });
      if (
        !player ||
        (await t.match.findFirst({
          where: { ...memberOf(other.userId), status: { in: ['active', 'finalizing'] } },
        })) ||
        (await t.match.findFirst({ where: offered(other.userId) }))
      )
        continue;
      const m = await createLobby(
        t,
        other.userId,
        { difficulty: input.difficulty, minutes: 15 },
        u.id,
        input.mode,
      );
      await t.ticket.deleteMany({ where: { userId: { in: [u.id, other.userId] } } });
      return { id: m.id };
    }
    const data = { ...input, createdAt: start, rating: u.rating, expiresAt: expires(45) };
    await t.ticket.upsert({ where: { userId: u.id }, create: { ...data, userId: u.id }, update: data });
    return { id: null };
  });
}
export async function queue(u: User, leave = false) {
  return db.$transaction(async (t) => {
    await serialize(t);
    const active = await t.match.findFirst({
      where: {
        ...memberOf(u.id),
        AND: [
          {
            OR: [
              { status: { in: ['active', 'finalizing'] } },
              { mode: { in: modes }, status: 'lobby', expiresAt: { gt: new Date() } },
            ],
          },
        ],
      },
      select: { id: true, status: true },
    });
    if (leave) await t.ticket.deleteMany({ where: { userId: u.id } });
    const ticket = await t.ticket.findFirst({ where: { userId: u.id, expiresAt: { gt: new Date() } } });
    return { active, ticket };
  });
}
export async function rankings() {
  const where = { verified: true, banned: false, visible: true };
  const [players, colleges] = await Promise.all([
    db.user.findMany({
      where: { ...where, games: { gt: 0 } },
      select: publicFields,
      orderBy: [{ rating: 'desc' }, { username: 'asc' }],
      take: 100,
    }),
    db.user.groupBy({ by: ['college'], where: { ...where, college: { not: null } }, _count: true }),
  ]);
  const teams = await Promise.all(
    colleges.map(async (c) => {
      const top = await db.user.findMany({
        where: { ...where, college: c.college, games: { gte: 10 } },
        select: publicFields,
        orderBy: [{ rating: 'desc' }, { username: 'asc' }],
        take: 10,
      });
      return {
        name: c.college,
        count: c._count,
        top,
        score: top.length === 10 ? top.reduce((sum, p) => sum + p.rating, 0) / 10 : null,
      };
    }),
  );
  return { players, colleges: teams.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)) };
}
export async function history(u: User, cursor?: string) {
  const matches = await db.match.findMany({
    where: { ...memberOf(u.id), status: { in: terminal }, startAt: { not: null } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(cursor ? { cursor: { id: ident.parse(cursor) }, skip: 1 } : {}),
    take: 31,
    select: {
      id: true,
      mode: true,
      status: true,
      startAt: true,
      solveMs: true,
      winnerId: true,
      puzzle: { select: { title: true } },
      host: { select: publicFields },
      guest: { select: publicFields },
      ratings: { where: { userId: u.id }, select: { delta: true } },
    },
  });
  return {
    items: matches
      .slice(0, 30)
      .map((m) => ({
        id: m.id,
        mode: m.mode,
        at: m.startAt,
        solveMs: m.solveMs,
        outcome:
          m.status === 'cancelled'
            ? 'Cancelled'
            : !m.winnerId
              ? 'Draw'
              : m.winnerId === u.id
                ? 'Win'
                : 'Loss',
        opponent: m.host.id === u.id ? m.guest : m.host,
        title: m.puzzle?.title,
        delta: m.ratings[0]?.delta,
      })),
    next: matches.length > 30 ? matches[29].id : null,
  };
}
export async function friends(u: User) {
  verified(u);
  const list = await db.friendship.findMany({ where: { OR: [{ sender: u.id }, { recipient: u.id }] } });
  const users = await db.user.findMany({
    where: { id: { in: list.map((f) => (f.sender === u.id ? f.recipient : f.sender)) }, banned: false },
    select: publicFields,
  });
  const matches = await db.match.findMany({
    where: {
      id: { in: list.flatMap((f) => (f.challenge ? [f.challenge] : [])) },
      ...memberOf(u.id),
      status: 'lobby',
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  return list.flatMap((f) => {
    const player = users.find((p) => p.id === f.sender || p.id === f.recipient);
    return player
      ? [
          {
            player,
            accepted: f.accepted,
            incoming: f.recipient === u.id,
            challenge: matches.some((m) => m.id === f.challenge) ? f.challenge : null,
          },
        ]
      : [];
  });
}
export async function friendAction(u: User, body: unknown) {
  verified(u);
  await limit('friend:' + u.id, 20, 60);
  const { username, action } = z
    .object({ username: ident, action: z.enum(['add', 'accept', 'remove', 'challenge']) })
    .strict()
    .parse(body);
  return db.$transaction(async (t) => {
    await serialize(t);
    const p = await t.user.findFirst({ where: { username, banned: false, verified: true } });
    check(p && p.id !== u.id, 'Choose another verified player.', 404);
    const id = [u.id, p.id].sort().join(':');
    const f = await t.friendship.findUnique({ where: { id } });
    if (action === 'add') {
      check(!f, 'Already connected or pending.', 409);
      await t.friendship.create({ data: { id, sender: u.id, recipient: p.id } });
    } else {
      check(f, 'No request found.', 404);
      if (action === 'remove') await t.friendship.delete({ where: { id } });
      else if (action === 'accept') {
        check(f.recipient === u.id);
        await t.friendship.update({ where: { id }, data: { accepted: true } });
      } else {
        check(f.accepted);
        if (
          f.challenge &&
          (await t.match.findFirst({
            where: { id: f.challenge, status: 'lobby', expiresAt: { gt: new Date() } },
          }))
        )
          return { id: f.challenge };
        await canPlay(t, u.id);
        await canPlay(t, p.id);
        const m = await createLobby(t, u.id, { difficulty: 'easy', minutes: 15 }, p.id);
        await t.friendship.update({ where: { id }, data: { challenge: m.id } });
        return { id: m.id };
      }
    }
    return { ok: true };
  });
}
export async function events(user?: User, id?: string) {
  const rows = await db.tournament.findMany({
    where: { id },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: {
      entries: { select: { user: { select: publicFields } } },
      matches: { select: { id: true, status: true, winnerId: true, hostId: true, guestId: true } },
    },
  });
  return rows.map((e) => {
    const standings = e.entries
      .map(({ user: p }) => {
        const games = e.matches.filter(
          (m) => m.status === 'completed' && (m.hostId === p.id || m.guestId === p.id),
        );
        return {
          ...p,
          played: games.length,
          points: games.reduce((s, m) => s + (m.winnerId === p.id ? 3 : m.winnerId === null ? 1 : 0), 0),
        };
      })
      .sort((a, b) => b.points - a.points || a.username.localeCompare(b.username));
    return {
      id: e.id,
      title: e.title,
      difficulty: e.difficulty,
      status: e.matches.length && e.matches.every((m) => terminal.includes(m.status)) ? 'finished' : e.status,
      standings,
      fixtures: e.matches.map(({ hostId, guestId, status, winnerId, id }) => ({
        hostId,
        guestId,
        status,
        winnerId,
        id: user && (user.id === hostId || user.id === guestId) ? id : null,
      })),
    };
  });
}
export async function tournament(u: User, body: unknown) {
  verified(u);
  const req = z
    .discriminatedUnion('action', [
      z.object({ action: z.literal('create'), title: z.string().trim().min(3).max(72), difficulty }).strict(),
      z.object({ action: z.enum(['enter', 'withdraw', 'start']), id: ident }).strict(),
    ])
    .parse(body);
  return db.$transaction(async (t: Tx) => {
    await serialize(t);
    if (req.action === 'create') {
      check(admin(u));
      const event = await t.tournament.create({ data: { title: req.title, difficulty: req.difficulty } });
      await t.audit.create({
        data: { actor: u.id, target: event.id, action: 'create tournament', reason: req.title },
      });
      return { id: event.id };
    }
    const event = await t.tournament.findUnique({
      where: { id: req.id },
      include: { entries: { include: { user: true } } },
    });
    check(event && event.status === 'open', 'Registration closed.', 409);
    const eligible = event.entries.filter((e) => !e.user.banned && e.user.verified);
    if (req.action === 'start') {
      check(admin(u));
      check(eligible.length >= 2, 'At least two verified entrants are required.', 409);
      for (let i = 0; i < eligible.length; i++)
        for (let j = i + 1; j < eligible.length; j++) {
          await createLobby(
            t,
            eligible[i].userId,
            { difficulty: event.difficulty as 'easy' | 'medium', minutes: 15 },
            eligible[j].userId,
            'tournament',
            { eventId: event.id },
          );
        }
      await t.tournament.update({ where: { id: req.id }, data: { status: 'running' } });
      await t.audit.create({
        data: { actor: u.id, target: req.id, action: 'start tournament', reason: event.title },
      });
    } else if (req.action === 'withdraw')
      await t.entry.deleteMany({ where: { eventId: req.id, userId: u.id } });
    else {
      check(event.entries.length < 8, 'The event is full.', 409);
      await t.entry.create({ data: { eventId: req.id, userId: u.id } });
    }
    return { id: req.id };
  });
}
