import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { Server } from 'socket.io';
import helmet from 'helmet';
import { HttpController } from './http';
import { db, redis, origin, authenticate, ident, limit, memberOf, check, lock, update } from './core';
import { dispatch, judge, recover } from './engine/matches';
import type { NestExpressApplication } from '@nestjs/platform-express';
@Module({ controllers: [HttpController] })
class AppModule {}
function recurring(ms: number, fn: () => Promise<unknown>) {
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (err) {
      console.warn('Background task failed:', fn.name, err instanceof Error ? err.name : 'unknown');
    } finally {
      busy = false;
    }
  }, ms);
}
async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.use(helmet());
  app.useBodyParser('json', { limit: '1mb' });
  if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
  app.enableCors({
    origin,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  const io = new Server(app.getHttpServer(), {
    transports: ['websocket'],
    allowRequest: (req, cb) => cb(null, req.headers.origin === origin),
    maxHttpBufferSize: 16384,
    perMessageDeflate: false,
  });
  io.use(async (socket, next) => {
    try {
      await limit('socket:' + socket.handshake.address, 600, 60);
      const { token, id } = socket.handshake.auth;
      check(typeof token === 'string');
      const matchId = ident.parse(id);
      const user = await authenticate(token);
      await limit('connections:' + user.id, 60, 60);
      check(await db.match.findFirst({ where: { id: matchId, ...memberOf(user.id) }, select: { id: true } }));
      socket.data = { id: matchId, userId: user.id };
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });
  io.on('connection', (socket) => {
    const { id, userId } = socket.data;
    const key = 'online:' + id + ':' + userId;
    const pulse = async () => {
      await redis
        .multi()
        .zremrangebyscore(key, '-inf', Date.now())
        .zadd(key, Date.now() + 25000, socket.id)
        .expire(key, 30)
        .exec();
    };
    const notify = () =>
      db
        .$transaction(async (t) => {
          await lock(t, id);
          await update(t, id);
        })
        .catch(() => undefined);
    const timer = recurring(10000, pulse);
    socket.join(id);
    void pulse()
      .then(notify)
      .catch(() => socket.disconnect());
    socket.on('disconnect', () => {
      clearInterval(timer);
      void redis
        .zrem(key, socket.id)
        .then(notify)
        .catch(() => undefined);
    });
    // Connections receive opaque invalidations only. Every state read reauthenticates.
    socket.onAny(() => socket.disconnect());
  });
  async function broadcast() {
    const batch = await db.notice.findMany({ orderBy: { createdAt: 'asc' }, take: 200 });
    if (!batch.length) return;
    for (const n of batch)
      io.to(n.matchId).emit('update', {
        type: 'match.updated',
        eventId: n.id,
        matchId: n.matchId,
        version: n.version,
        schemaVersion: 1,
        serverTime: new Date(),
      });
    await db.notice.deleteMany({ where: { id: { in: batch.map((n) => n.id) } } });
  }
  async function cleanup() {
    await db.ticket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await db.attempt.updateMany({
      where: { receivedAt: { lt: new Date(Date.now() - 30 * 86400000) }, source: { not: null } },
      data: { source: null, customInput: null, output: null, error: null },
    });
  }
  await db.$connect();
  const tasks = [
    recurring(150, broadcast),
    recurring(700, dispatch),
    recurring(1000, recover),
    recurring(3600000, cleanup),
  ];
  await app.listen(Number(process.env.PORT || 4000), process.env.HOST_BIND || '127.0.0.1');
  console.log('AlgoArena API listening');
  const close = async () => {
    tasks.forEach(clearInterval);
    await io.close();
    await app.close();
    await judge.close();
    await db.$disconnect();
    redis.disconnect();
  };
  process.once('SIGTERM', () => void close());
  process.once('SIGINT', () => void close());
}
main().catch(() => {
  console.error('Server startup failed. Check database, port and environment.');
  process.exitCode = 1;
});
