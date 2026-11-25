import { spawn, type ChildProcess } from 'node:child_process';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

// These tests run the real LAN server (npm run lan's script) on spare ports, serving the
// built game from LAN_OUT_DIR (dist by default), and seat players from separate browser
// contexts, as separate iPads would be.
// Chromium on macOS draws each page in software, so two players at once take minutes.
test.describe.configure({ mode: 'serial', timeout: 360_000 });

const port = 4380 + Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const base = `https://localhost:${port}`;
let server: ChildProcess;

test.beforeAll(async () => {
  server = spawn('node', ['scripts/lan.mjs'], {
    env: { ...process.env, LAN_PORT: String(port), LAN_SETUP_PORT: String(port + 100), LAN_OUT_DIR: process.env.LAN_OUT_DIR ?? 'dist' },
    stdio: 'pipe',
  });
  let log = '';
  server.stdout?.on('data', (d) => (log += d));
  server.stderr?.on('data', (d) => (log += d));
  const end = Date.now() + 30_000;
  for (;;) {
    if (log.includes('Ctrl+C to stop')) return;
    if (server.exitCode !== null || Date.now() > end) throw new Error('The LAN server did not start:\n' + log);
    await new Promise((r) => setTimeout(r, 200));
  }
});

test.afterAll(() => {
  server?.kill();
});

// Each player's page keeps rendering until its context closes; close them between tests.
const contexts: BrowserContext[] = [];
async function newContext(browser: Browser) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  contexts.push(context);
  return context;
}
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

async function joinAs(browser: Browser, name: string, input: 'mouse' | 'touch' = 'mouse'): Promise<Page> {
  const context = await newContext(browser);
  const page = await context.newPage();
  await page.goto(base + '/?quality=low&input=' + input);
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Join game' }).click();
  const lobby = page.locator('#lobby');
  await expect(lobby).toBeVisible();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(lobby.getByRole('list', { name: 'Players' }).getByRole('listitem')).not.toHaveCount(0);
  const field = lobby.getByRole('textbox', { name: 'Your name' });
  await field.fill(name);
  await field.press('Enter');
  await expect(lobby.getByRole('list', { name: 'Players' })).toContainText(name);
  return page;
}

const players = (page: Page) => page.locator('#lobby').getByRole('list', { name: 'Players' }).getByRole('listitem');
const row = (page: Page, name: string) => players(page).filter({ hasText: name });

test('two players meet in the lobby, pick capture the flag, chat, and start', async ({ browser, browserName }) => {
  const dad = await joinAs(browser, 'Dad');
  // Chromium refuses mouse capture on a page whose certificate it doesn't trust, as here
  // (ignoreHTTPSErrors); iPads trust it after setup. So in Chromium, Sam plays by touch.
  const sam = await joinAs(browser, 'Sam', browserName === 'chromium' ? 'touch' : 'mouse');

  // Both see both, and Dad, first in, is the host.
  await expect(players(dad)).toHaveCount(2);
  await expect(players(sam)).toHaveCount(2);
  await expect(row(sam, 'Dad')).toContainText('host');
  await expect(sam.getByRole('combobox', { name: 'Game type' })).toBeDisabled();
  await expect(dad.getByRole('combobox', { name: 'Game type' })).toBeEnabled();

  // Capture the flag deals the teams; Sam can switch.
  await dad.getByRole('combobox', { name: 'Game type' }).selectOption('ctf');
  await expect(sam.getByRole('combobox', { name: 'Game type' })).toHaveValue('ctf');
  await expect(sam.getByRole('combobox', { name: 'Arena' })).toHaveValue('downtown');
  await expect(row(sam, 'Dad')).toContainText('Red');
  await expect(row(dad, 'Sam')).toContainText('Blue');
  await sam.getByRole('button', { name: 'Join Red' }).click();
  await expect(row(dad, 'Sam')).toContainText('Red');
  await sam.getByRole('button', { name: 'Join Blue' }).click();
  await expect(row(dad, 'Sam')).toContainText('Blue');

  // Chat, shown as plain text.
  await sam.getByRole('textbox', { name: 'Message' }).fill('<b>hi</b> dad');
  await sam.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(dad.getByRole('log', { name: 'Chat' })).toContainText('Sam: <b>hi</b> dad');

  // Start waits for everyone to be ready.
  await dad.getByRole('button', { name: 'Start' }).click();
  await expect(dad.locator('#lobby-status')).toHaveText('Waiting for Dad and Sam to be ready.');
  await dad.getByRole('button', { name: 'Ready' }).click();
  await sam.getByRole('button', { name: 'Ready' }).click();
  await expect(row(dad, 'Sam')).toContainText('ready');
  await dad.getByRole('button', { name: 'Start' }).click();

  // Everyone gets Enter game, and it takes them into the town.
  await expect(sam.locator('#lobby-game')).toHaveText('Capture the flag at Downtown Mill Valley is on.');
  // Capturing the mouse needs the page in front, as with Play.
  await sam.bringToFront();
  await sam.getByRole('button', { name: 'Enter game' }).click();
  await expect(sam.locator('#hud')).toBeVisible();
  await expect(sam.locator('#lobby')).toBeHidden();

  // From the pause menu, the Lobby button opens the lobby again; the host ends the game.
  await sam.keyboard.press('Escape');
  await expect(sam.getByRole('button', { name: 'Lobby' })).toBeVisible();
  await sam.getByRole('button', { name: 'Lobby' }).click();
  await expect(sam.locator('#lobby')).toBeVisible();
  await dad.getByRole('button', { name: 'End game' }).click();
  await expect(sam.getByRole('button', { name: 'Enter game' })).toBeHidden();
  await expect(sam.getByRole('log', { name: 'Chat' })).toContainText('Dad ended the game.');

  // Leaving frees the seat.
  await sam.getByRole('button', { name: 'Leave' }).click();
  await expect(sam.locator('#menu')).toBeVisible();
  await expect(players(dad)).toHaveCount(1);
  await expect(dad.getByRole('log', { name: 'Chat' })).toContainText('Sam left.');
});

test('the name is remembered for next time', async ({ browser }) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  await page.goto(base + '/?quality=low&input=mouse');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Join game' }).click();
  const field = page.getByRole('textbox', { name: 'Your name' });
  await field.fill('Leo');
  await field.press('Enter');
  await expect(page.locator('#lobby')).toContainText('Leo');
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Join game' }).click();
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Leo');
  await expect(players(page).filter({ hasText: 'Leo' })).toHaveCount(1);
});

test('a copy of the game without the server shows no Join game', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('button', { name: 'Join game' })).toBeHidden();
});
