import { All, Controller, Req, Res, HttpException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { Request, Response } from 'express';
import { z } from 'zod';
import {
  authenticate,
  check,
  db,
  guest,
  ident,
  judgePaused,
  isGuest,
  limit,
  memberOf,
  publicFields,
  self,
  settings,
  verified,
} from './core';
import { admit, judge, createLobby, join, manage, snapshot } from './engine/matches';
import { events, friendAction, friends, history, matchmake, queue, rankings, tournament } from './community';
import { draft, moderate, overview, preview } from './moderation';
import { coach } from './coach';

const updateProfile = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z][a-z0-9_]{2,23}$/)
      .refine((v) => !v.startsWith('guest_')),
    name: z.string().trim().min(2).max(32),
    language: z.enum(['python', 'cpp']),
    visible: z.boolean(),
  })
  .strict();
async function report(u: User, id: string, body: unknown) {
  await limit('report:' + u.id, 5, 3600);
  const m = await db.match.findFirst({ where: { id, ...memberOf(u.id) } });
  check(m);
  const data = z
    .object({
      category: z.enum(['technical', 'cheating', 'abuse']),
      details: z.string().max(500).default(''),
    })
    .strict()
    .parse(body);
  await db.report.create({
    data: { ...data, reporter: u.id, target: m.hostId === u.id ? m.guestId : m.hostId, matchId: id },
  });
  return { ok: true };
}
async function handle(req: Request) {
  const method = req.method,
    body: unknown = req.body,
    ip = req.ip || 'unknown';
  const path = req.path.replace(/^\/v1/, '');
  const read = method === 'GET',
    post = method === 'POST';
  const token = req.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (read && path === '/health') {
    await db.$queryRaw`SELECT 1`;
    const judgeStatus = !judge.enabled() ? 'disabled'
      : await judgePaused() ? 'paused'
      : await judge.ready() ? 'ready' : 'worker_unavailable';
    return { ok: true, judgeReady: judgeStatus === 'ready', judgeStatus };
  }
  await limit('ip:' + ip, 1800, 60);
  if (path === '/guest' && post) {
    await limit('guest:' + ip, 15, 600);
    return guest();
  }
  if (path === '/leaderboards' && read) return rankings();
  if (path === '/events' && read)
    return events(token ? await authenticate(token) : undefined, ident.optional().parse(req.query.id));
  if (path.startsWith('/profiles/') && read) {
    const username = ident.parse(path.slice(10));
    const user = await db.user.findFirst({
      where: { username, visible: true, banned: false, verified: true },
      select: publicFields,
    });
    check(user, 'This profile is private or unavailable.', 404);
    const [played, wins] = await Promise.all([
      db.match.count({ where: { ...memberOf(user.id), status: 'completed' } }),
      db.match.count({ where: { winnerId: user.id, status: 'completed' } }),
    ]);
    return { ...user, played, wins };
  }
  const u = await authenticate(token || '');
  await limit('user:' + u.id, 240, 60);
  if (path === '/me') {
    if (read) return self(u);
    if (method === 'PATCH') {
      const data = updateProfile.parse(body);
      check(!isGuest(u), 'Sign in to customize your profile.');
      return self(await db.user.update({ where: { id: u.id }, data }));
    }
  }
  if (path === '/lobbies' && post) {
    await limit('rooms:' + u.id, isGuest(u) ? 6 : 20, 600);
    const config = settings.parse(body);
    const room = await db.$transaction((t) => createLobby(t, u.id, config));
    return { id: room.id };
  }
  if (path === '/join' && post) {
    await limit('join:' + u.id, 45, 60);
    const input = z.object({ invite: ident }).strict().parse(body);
    return snapshot(await join(u, input.invite), u);
  }
  if (path === '/queue') {
    if (post) return matchmake(u, body);
    if (read || method === 'DELETE') return queue(u, !read);
  }
  if (path === '/history' && read) return history(u, ident.optional().parse(req.query.cursor));
  if (path === '/friends') {
    if (read) return friends(u);
    if (post) return friendAction(u, body);
  }
  if (path === '/events' && post) return tournament(u, body);
  if (path === '/admin' && read) return overview(u);
  if (path === '/admin' && post) return moderate(u, body);
  if (path === '/admin/draft' && post) return draft(u, body);
  if (path.startsWith('/admin/problems/') && read) return preview(u, ident.parse(path.slice(16)));
  const match = path.match(/^\/matches\/([a-zA-Z0-9_-]{1,80})(?:\/([a-z]+))?$/);
  if (match) {
    const [, id, action] = match;
    if (!action && read) return snapshot(id, u);
    if (action === 'coach' && (read || post || method === 'DELETE')) {
      if (post) verified(u);
      return coach(u, id, method, body);
    }
    if (post) {
      if (action === 'report') return report(u, id, body);
      if (action === 'attempts') {
        await limit('attempts:' + ip, 400, 60);
        await limit('attempts:' + u.id, 35, 60);
        return admit(id, u, body);
      }
      if (['ready', 'settings', 'rematch', 'concede', 'leave'].includes(action)) {
        await manage(id, u, action, body);
        return snapshot(id, u);
      }
    }
  }
  throw new HttpException('Unknown endpoint', 404);
}
@Controller('v1')
export class HttpController {
  @All('*route')
  async endpoint(@Req() req: Request, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      res.json(await handle(req));
    } catch (err) {
      if (err instanceof HttpException) {
        if (err.getStatus() === 429) res.setHeader('Retry-After', '5');
        res.status(err.getStatus()).json({ message: err.message });
      } else if (err instanceof z.ZodError)
        res.status(400).json({ message: 'Check the supplied fields and limits.' });
      else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        res.status(409).json({ message: 'This entry already exists.' });
      else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025')
        res.status(404).json({ message: 'Record not found.' });
      else {
        console.error('Request failed', err instanceof Error ? err.name : 'unavailable');
        res.status(503).json({ message: 'Service unavailable. Retry shortly.' });
      }
    }
  }
}
