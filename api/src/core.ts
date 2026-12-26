import 'dotenv/config';
import { Prisma, PrismaClient, User, Match } from '@prisma/client';
import { HttpException } from '@nestjs/common';
import { createHmac, createHash, randomBytes } from 'node:crypto';
import Redis from 'ioredis';
import { verifyToken, createClerkClient } from '@clerk/backend';
import { z } from 'zod';
export const db = new PrismaClient();
export type Tx = Prisma.TransactionClient;
export const redis = new Redis(z.string().url().parse(process.env.REDIS_URL), {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
});
redis.on('error', () => console.error('Redis unavailable'));
const secret = z.string().min(32).parse(process.env.INVITE_SECRET);
export const origin = z.string().url().parse(process.env.WEB_ORIGIN);
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const invite = (id: string) =>
  createHmac('sha256', secret)
    .update('invite:' + id)
    .digest('base64url');
export const isGuest = (u: User) => u.subject.startsWith('guest:');
export const admin = (u: User) =>
  !isGuest(u) &&
  u.verified &&
  !!process.env.ADMIN_CLERK_IDS?.split(',')
    .map((s) => s.trim())
    .includes(u.subject);
export const publicFields = {
  id: true,
  name: true,
  username: true,
  rating: true,
  games: true,
  college: true,
};
export const profile = (u: User) => ({
  id: u.id,
  name: u.name,
  username: u.username,
  rating: u.rating,
  games: u.games,
  college: u.college,
});
export const self = (u: User) => ({
  ...profile(u),
  admin: admin(u),
  guest: isGuest(u),
  language: u.language,
  visible: u.visible,
  verified: u.verified,
});
export function check(ok: unknown, message = 'Access denied', status = 403): asserts ok {
  if (!ok) throw new HttpException(message, status);
}
export const participant = (m: Match, id: string) => m.hostId === id || m.guestId === id;
export const memberOf = (id: string) => ({ OR: [{ hostId: id }, { guestId: id }] });
export function verified(u: User) {
  check(u.verified && !isGuest(u), 'Sign in with a verified email to use this feature.');
}
export async function limit(key: string, count: number, seconds: number) {
  const hits = await redis.eval(
    "local n=redis.call('INCR', KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
    1,
    'limit:' + key,
    seconds,
  );
  check(Number(hits) <= count, 'Slow down and retry shortly.', 429);
}
export async function lock(t: Tx, id: string) {
  await t.$queryRaw`SELECT id FROM "Match" WHERE id=${id} FOR UPDATE`;
  const m = await t.match.findUnique({ where: { id } });
  check(m, 'Could not find this match.', 404);
  return m;
}
export async function serialize(t: Tx) {
  await t.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(7276128)`;
}
export async function now(t: Tx) {
  return (await t.$queryRaw<{ stamp: Date }[]>`SELECT clock_timestamp() AS stamp`)[0].stamp;
}
export async function update(t: Tx, id: string, patch: Prisma.MatchUncheckedUpdateInput = {}) {
  const m = await t.match.update({ where: { id }, data: { ...patch, version: { increment: 1 } } });
  await t.notice.create({ data: { matchId: id, version: m.version } });
  return m;
}
export const tokenId = () => randomBytes(24).toString('base64url');
export async function guest() {
  const token = 'g_' + tokenId();
  const username = 'guest_' + randomBytes(5).toString('hex');
  const user = await db.user.create({
    data: { subject: 'guest:' + hash(token), name: 'Guest ' + username.slice(-4).toUpperCase(), username },
  });
  return { token, user: self(user) };
}
export async function authenticate(token: string) {
  check(token && token.length <= 8192, 'Session required.', 401);
  if (token.startsWith('g_')) {
    const u = await db.user.findUnique({ where: { subject: 'guest:' + hash(token) } });
    check(u && Date.now() - u.createdAt.getTime() < 86400000, 'Guest session expired.', 401);
    check(!u.banned, 'Account suspended.');
    return u;
  }
  const secretKey = process.env.CLERK_SECRET_KEY;
  check(secretKey, 'Account sign-in is unavailable.', 503);
  const jwt = await verifyToken(token, { secretKey, authorizedParties: [origin] }).catch(() => null);
  check(jwt?.sub && jwt.sid && jwt.azp === origin, 'Invalid or expired session.', 401);
  const subject = jwt.sub;
  const existing = await db.user.findUnique({ where: { subject } });
  check(!existing?.banned, 'Account suspended.');
  if (existing && (await redis.get('synced:' + subject))) return existing;
  const clerk = createClerkClient({ secretKey });
  const c = await clerk.users.getUser(subject);
  check(!c.banned && !c.locked, 'Account suspended.');
  const email = c.emailAddresses.find(
    (e) => e.id === c.primaryEmailAddressId && e.verification?.status === 'verified',
  );
  const domains = z.record(z.string(), z.string()).parse(JSON.parse(process.env.COLLEGE_DOMAINS || '{}'));
  const college = email ? (domains[email.emailAddress.toLowerCase().split('@')[1]] ?? null) : null;
  const username = 'player_' + randomBytes(6).toString('hex');
  const data = { college, verified: !!email };
  const u = await db.user.upsert({
    where: { subject },
    update: data,
    create: { ...data, subject, username, name: c.firstName?.slice(0, 32) || username },
  });
  await redis.set('synced:' + subject, '1', 'EX', 300);
  check(!u.banned, 'Account suspended.');
  return u;
}
export const difficulty = z.enum(['easy', 'medium']);
export const settings = z
  .object({ difficulty, minutes: z.union([z.literal(10), z.literal(15), z.literal(20)]) })
  .strict();
export const ident = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const terminal = ['cancelled', 'completed'];
export const pending = ['queued', 'running'];
export const judgePaused = async (t: Tx = db) =>
  !!(await t.control.findUnique({ where: { id: 'judge' } }))?.paused;
