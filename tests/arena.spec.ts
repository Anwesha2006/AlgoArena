import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { PrismaClient } from '../api/node_modules/@prisma/client';
import { config } from '../api/node_modules/dotenv';

// Local UI fixture only. No source is sent or graded and no verdict is injected.
// This test begins from a committed active state and exercises concession and rematch.
test('Monaco, reconnect, concession and rematch with two real sessions', async ({
  browser,
  request,
  baseURL,
}) => {
  test.skip(process.env.LOCAL_ARENA_TEST !== '1', 'Local-only PostgreSQL fixture');
  expect(baseURL).toBe('http://localhost:3000');
  config({ path: 'api/.env', quiet: true });
  const url = new URL(process.env.DATABASE_URL!);
  expect(url.hostname).toBe('127.0.0.1');
  expect(url.port).toBe('55432');
  expect(url.pathname).toBe('/arena');
  const db = new PrismaClient();
  const users: string[] = [];
  const create = async () => {
    const result = await request.post('http://localhost:4000/v1/guest', { data: {} });
    expect(result.ok()).toBeTruthy();
    const { token, user } = await result.json();
    const id = user.id;
    const record = await db.user.findUniqueOrThrow({
      where: { id, subject: 'guest:' + createHash('sha256').update(token).digest('hex') },
    });
    users.push(record.id);
    return { id, token };
  };
  const a = await browser.newPage({ baseURL }),
    b = await browser.newPage({ baseURL });
  try {
    const [one, two] = await Promise.all([create(), create()]);
    const puzzle = await db.puzzle.findFirstOrThrow({ where: { difficulty: 'easy', status: 'published' } });
    const match = await db.match.create({
      data: {
        hostId: one.id,
        guestId: two.id,
        status: 'active',
        minutes: 15,
        difficulty: 'easy',
        puzzleId: puzzle.id,
        hostReady: true,
        guestReady: true,
        startAt: new Date(),
        deadlineAt: new Date(Date.now() + 900000),
        expiresAt: new Date(Date.now() + 900000),
      },
    });
    for (const [page, player] of [
      [a, one],
      [b, two],
    ] as const) {
      await page.addInitScript((token) => localStorage.setItem('arena.visitor', token), player.token);
      await page.goto('/duel/' + match.id);
      await expect(page.locator('.monaco-editor').first()).toBeVisible();
      await expect(page.getByRole('heading', { name: puzzle.title })).toBeVisible();
      await expect(page.getByTitle('Live')).toBeVisible();
    }
    await a.screenshot({ path: '.local/arena.png' });
    await b.setViewportSize({ width: 390, height: 844 });
    await b.screenshot({ path: '.local/arena-mobile.png', fullPage: true });
    expect(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await b.setViewportSize({ width: 1440, height: 960 });
    await a.locator('.monaco-editor .view-lines').first().click();
    await a.keyboard.press('Control+End');
    await a.keyboard.press('Enter');
    await a.keyboard.type('# local draft only');
    await a.reload();
    await expect(a.locator('.monaco-editor .view-lines').first()).toContainText('local');
    await a.getByRole('button', { name: 'Concede duel' }).click();
    await a.getByRole('button', { name: 'Concede', exact: true }).click();
    await expect(a.getByRole('heading', { name: 'Defeat' })).toBeVisible();
    await expect(b.getByRole('heading', { name: 'Victory' })).toBeVisible();
    await b.screenshot({ path: '.local/result.png' });
    await a.getByRole('button', { name: 'Unranked rematch' }).click();
    await b.getByRole('button', { name: 'Accept rematch' }).click();
    await expect(a).toHaveURL(/lobby\//);
    await expect(b).toHaveURL(a.url());
  } finally {
    await Promise.all([a.close(), b.close()]);
    const own = await db.match.findMany({ where: { hostId: { in: users } }, select: { id: true } });
    const ids = own.map((m) => m.id);
    await db.notice.deleteMany({ where: { matchId: { in: ids } } });
    await db.match.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
