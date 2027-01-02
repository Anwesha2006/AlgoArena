import { test, expect } from '@playwright/test';
test('play recovers when the API starts after the web app', async ({ page }) => {
  await page.route('**/v1/health', route => route.abort(), { times: 1 });
  await page.goto('/play?mode=private');
  const notice = page.getByText(/Retrying automatically/);
  const play = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(notice).toBeVisible();
  await expect(play).toBeDisabled();
  await page.getByRole('button', { name: 'medium', exact: true }).click();
  await expect(notice).toBeHidden();
  await expect(play).toBeEnabled();
  await expect(page.getByRole('button', { name: 'medium', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('play distinguishes a failed queue lookup and retries it on demand', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arena.visitor', 'test-session'));
  await page.route('**/v1/me', route => route.fulfill({ json: { id: 'player', name: 'Guest', guest: true } }));
  await page.route('**/v1/queue', route => route.fulfill({ json: { active: null, ticket: null } }));
  await page.route('**/v1/queue', route => route.fulfill({
    status: 503, json: { message: 'Queue temporarily unavailable.' },
  }), { times: 1 });
  await page.goto('/play?mode=private');
  await expect(page.getByText(/Queue temporarily unavailable/)).toBeVisible();
  await page.getByRole('button', { name: 'Retry queue check' }).click();
  await expect(page.getByRole('button', { name: 'Create room' })).toBeEnabled();
  await expect(page.getByText(/Queue temporarily unavailable/)).toBeHidden();
});

test('home and navigation scale to mobile', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Outcode/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: '.local/home.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '.local/mobile.png' });
  for (const path of [
    '/',
    '/play',
    '/login',
    '/leaderboard',
    '/events',
    '/friends',
    '/matches',
    '/settings',
    '/admin',
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('main')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBeTruthy();
  }
});
test('two separate guest sessions join and receive lobby updates', async ({ page, browser, baseURL }) => {
  await page.goto('/play?mode=private');
  await page.getByRole('button', { name: 'medium', exact: true }).click();
  await page.getByRole('button', { name: '10 min', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('button', { name: 'medium', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '10 min', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page).toHaveURL(/lobby\//);
  await expect(page.getByText(/invite/i).first()).toBeVisible();
  await page.screenshot({ path: '.local/lobby.png' });
  const id = page.url().split('/').pop();
  const res = await page.evaluate(
    async ({ id, api }) => {
      const result = await fetch(api + '/v1/matches/' + id, {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('arena.visitor') },
      });
      return await result.json();
    },
    { id, api: process.env.API_TEST_URL || 'http://localhost:4000' },
  );
  expect(res.invite).toBeTruthy();
  expect(res.difficulty).toBe('medium');
  expect(res.minutes).toBe(10);
  if (!res.judgeReady) {
    await expect(page.getByText(/Code judging is unavailable/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ready up' })).toBeDisabled();
  }
  const other = await browser.newPage({ baseURL });
  try {
    await other.goto('/lobby/' + res.invite);
    await other.getByRole('button', { name: 'Continue as guest' }).click();
    await expect(other.getByText(res.host.name, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Guest [A-F0-9]{4}/i)).toHaveCount(2);
    await expect(page.getByTitle('Live')).toBeVisible();
    await expect(other.getByTitle('Live')).toBeVisible();
    await expect(page.getByText('Connected', { exact: true })).toHaveCount(2);
    await page.getByRole('button', { name: '20 min' }).click();
    await expect(other.getByText('20 min', { exact: false })).toBeVisible();
    if (res.judgeReady) {
      await expect(page.getByText(/Code judging is unavailable/)).toHaveCount(0);
      await expect(other.getByRole('button', { name: 'Ready up' })).toBeEnabled();
      await page.getByRole('button', { name: 'Ready up' }).click();
      await page.getByRole('button', { name: /Ready .* Undo/ }).click();
      await expect(page.getByRole('button', { name: 'Ready up' })).toBeEnabled();
    }
    await page.screenshot({ path: '.local/seated.png' });
    await other.reload();
    await expect(other.getByText(res.host.name, { exact: true }).first()).toBeVisible();
  } finally {
    await other.close();
  }
});

test('guest sign-in remains available when Clerk cannot load', async ({ page }) => {
  await page.route('**/clerk.browser.js*', route => route.abort());
  await page.goto('/login?next=/play');
  await expect(page.getByText(/Account sign-in is unavailable/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue as guest' })).toBeEnabled();
});
