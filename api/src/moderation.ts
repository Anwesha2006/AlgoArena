import { User } from '@prisma/client';
import { z } from 'zod';
import {
  admin,
  check,
  db,
  difficulty,
  ident,
  judgePaused,
  lock,
  memberOf,
  pending,
  serialize,
  terminal,
} from './core';
import { available, cancel, visibleProblem } from './engine/matches';
import type { Problem } from './bank';
export async function overview(u: User) {
  check(admin(u));
  const [active, queued, users, paused, judgeReady, reports, problems, audit, suspended] = await Promise.all([
    db.match.count({ where: { status: { in: ['active', 'finalizing'] } } }),
    db.attempt.count({ where: { verdict: { in: pending } } }),
    db.user.count(),
    judgePaused(),
    available(),
    db.report.findMany({ orderBy: [{ resolved: 'asc' }, { createdAt: 'desc' }], take: 100 }),
    db.puzzle.findMany({
      select: { id: true, title: true, difficulty: true, status: true, version: true },
      orderBy: { title: 'asc' },
    }),
    db.audit.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    db.user.findMany({ where: { banned: true }, select: { id: true, username: true } }),
  ]);
  return {
    counts: { active, pending: queued, users },
    paused,
    judgeReady,
    reports,
    problems,
    audit,
    suspended,
  };
}
const reason = z.string().trim().min(5).max(300);
const text = z.string().min(1).max(5000);
const sample = z
  .object({
    input: z
      .string()
      .max(61440)
      .refine((v) => Buffer.byteLength(v) <= 61440),
    output: z.string().max(4096),
  })
  .strict();
const schema = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{2,50}$/),
    version: z.number().int().min(1).max(9999),
    title: z.string().trim().min(2).max(96),
    difficulty,
    statement: text,
    input: text,
    output: text,
    tags: z.array(z.string().min(1).max(40)).min(1).max(10),
    constraints: z.array(text).min(1).max(12),
    reference: text,
    starter: z.object({ python: text, cpp: text }).strict(),
    samples: z.array(sample).min(1).max(2),
    hidden: z.array(sample).min(3).max(6),
    cpuSeconds: z.number().int().min(1).max(2),
    memoryKb: z.literal(131072),
  })
  .strict();
export async function draft(u: User, body: unknown) {
  check(admin(u));
  const { problem: p, reason: why } = z.object({ problem: schema, reason }).strict().parse(body);
  check(
    new Set([...p.samples, ...p.hidden].map((s) => s.input)).size === p.samples.length + p.hidden.length,
    'Use distinct test inputs.',
    400,
  );
  const id = p.id + '-v' + p.version;
  await db.$transaction([
    db.puzzle.create({
      data: { id, slug: p.id, version: p.version, difficulty: p.difficulty, title: p.title, data: p },
    }),
    db.audit.create({ data: { action: 'draft', target: id, actor: u.id, reason: why } }),
  ]);
  return { id };
}
export async function preview(u: User, id: string) {
  check(admin(u));
  const p = await db.puzzle.findUnique({ where: { id } });
  check(p, 'Problem unavailable.', 404);
  return visibleProblem(p.data as unknown as Problem);
}
export async function moderate(u: User, body: unknown) {
  check(admin(u));
  const request = z
    .object({
      action: z.enum(['pause', 'resume', 'ban', 'unban', 'resolve', 'publish', 'archive', 'review']),
      target: ident,
      reason,
    })
    .strict()
    .parse(body);
  const { target, action } = request;
  await db.$transaction(
    async (t) => {
      await serialize(t);
      if (action === 'pause' || action === 'resume') {
        check(target === 'judge', 'Invalid target.', 400);
        const paused = action === 'pause';
        await t.control.upsert({
          where: { id: 'judge' },
          create: { id: 'judge', paused },
          update: { paused },
        });
      } else if (action === 'ban' || action === 'unban') {
        const actor = await t.user.findUnique({ where: { id: target } });
        check(actor && !admin(actor), 'Cannot suspend this account.', 403);
        await t.ticket.deleteMany({ where: { userId: target } });
        await t.user.update({ where: { id: target }, data: { banned: action === 'ban' } });
      } else if (action === 'resolve') {
        await t.report.update({ where: { id: target }, data: { resolved: true } });
      } else {
        const before = { review: 'draft', publish: 'reviewed', archive: 'published' }[action]!;
        const status = { review: 'reviewed', publish: 'published', archive: 'archived' }[action]!;
        const item = await t.puzzle.findFirst({ where: { id: target, status: before } });
        check(item, 'Invalid problem state.', 409);
        if (action === 'publish')
          await t.puzzle.updateMany({
            where: { slug: item.slug, status: 'published' },
            data: { status: 'archived' },
          });
        await t.puzzle.update({ where: { id: target }, data: { status } });
      }
      if (action === 'pause' || action === 'ban') {
        const rooms = await t.match.findMany({
          where: {
            ...(action === 'ban' ? memberOf(target) : {}),
            status: { in: action === 'pause' ? ['active', 'finalizing'] : ['lobby', 'active', 'finalizing'] },
          },
          orderBy: { id: 'asc' },
          select: { id: true },
        });
        for (const room of rooms) {
          const m = await lock(t, room.id);
          if (!terminal.includes(m.status))
            await cancel(
              t,
              m,
              action === 'pause'
                ? 'An administrator paused judging.'
                : 'A participant is no longer eligible.',
            );
        }
      }
      await t.audit.create({ data: { actor: u.id, ...request } });
    },
    { timeout: 15000 },
  );
  return { ok: true };
}
