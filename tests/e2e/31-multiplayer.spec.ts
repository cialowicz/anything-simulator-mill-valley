import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

// These tests run the real LAN server (npm run lan's script) on spare ports, serving the
// built game from LAN_OUT_DIR (dist by default), and seat players from separate browser
// contexts, as separate iPads would be.
// Chromium on macOS draws each page in software, so two players at once take minutes.
test.describe.configure({ mode: 'serial', timeout: 360_000 });

let base = '';
let server: ChildProcess;

/** A port nothing is listening on right now, so parallel runs and other servers don't collide. */
function freePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '0.0.0.0', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

test.beforeAll(async () => {
  const port = await freePort(),
    setupPort = await freePort();
  base = `https://localhost:${port}`;
  server = spawn('node', ['scripts/lan.mjs'], {
    env: { ...process.env, LAN_PORT: String(port), LAN_SETUP_PORT: String(setupPort), LAN_OUT_DIR: process.env.LAN_OUT_DIR ?? 'dist' },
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

type Sim = {
  simulator: {
    game: { walker: { x: number; z: number }; paused: boolean };
    remotes: { markers(): { id: string; name: string; color: string; x: number; z: number }[] };
  };
};
const where = (page: Page) => page.evaluate(() => ({ ...(window as unknown as Sim).simulator.game.walker }));
const seen = (page: Page, name: string) =>
  page.evaluate((n) => (window as unknown as Sim).simulator.remotes.markers().find((m) => m.name === n) ?? null, name);

test('players see each other in the town, chat in the game, and go to each other', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  // Chromium refuses mouse capture here (see above), so both play by touch there. New names:
  // the first test's players closed without leaving, so their seats wait 60 s under theirs.
  const input = browserName === 'chromium' ? 'touch' : 'mouse';
  const mom = await joinAs(browser, 'Mom', input);
  const ben = await joinAs(browser, 'Ben', input);

  // Poses flow as soon as you've joined, even from the lobby.
  await expect.poll(() => seen(ben, 'Mom'), { timeout: 30_000 }).not.toBeNull();
  expect((await seen(ben, 'Mom'))!.color).toMatch(/^#[0-9a-f]{6}$/);

  // Mom goes into the town and walks; Ben sees her where he is.
  await mom.bringToFront();
  await mom.getByRole('button', { name: 'Back' }).click();
  await mom.getByRole('button', { name: 'Play' }).click();
  await expect(mom.locator('#hud')).toBeVisible();
  const start = await where(mom);
  // Walk until 2 m from the start (software-drawn Chromium runs slower than real time).
  await mom.keyboard.down('KeyW');
  await expect
    .poll(async () => {
      const p = await where(mom);
      return Math.hypot(p.x - start.x, p.z - start.z);
    }, { timeout: 60_000 })
    .toBeGreaterThan(2);
  await mom.keyboard.up('KeyW');
  await mom.waitForTimeout(500);
  const walked = await where(mom);
  await expect
    .poll(async () => {
      const m = await seen(ben, 'Mom');
      return m ? Math.hypot(m.x - walked.x, m.z - walked.z) : Infinity;
    }, { timeout: 30_000 })
    .toBeLessThan(1.5);

  // Chat in the game: Enter opens the chat line; the line reaches the lobby and Mom's feed.
  await mom.keyboard.press('Enter');
  await expect(mom.getByRole('textbox', { name: 'Chat message' })).toBeFocused();
  await mom.keyboard.type('come here ben');
  await mom.keyboard.press('Enter');
  await expect(mom.locator('#chat-bar')).toBeHidden();
  await expect(mom.locator('#chat-feed')).toContainText('Mom: come here ben');
  await expect(ben.getByRole('log', { name: 'Chat' })).toContainText('Mom: come here ben');
  // Typing didn't move Mom (W, A, S, D in the text went to the chat line).
  const after = await where(mom);
  expect(Math.hypot(after.x - walked.x, after.z - walked.z)).toBeLessThan(0.5);

  // Ben goes to Mom from the lobby, lands just behind her, and everyone hears of it.
  await ben.bringToFront();
  await ben.getByRole('button', { name: 'Go to Mom' }).click();
  await expect(ben.locator('#hud')).toBeVisible();
  const landed = await where(ben);
  expect(Math.hypot(landed.x - walked.x, landed.z - walked.z)).toBeLessThan(4.5);
  await expect(ben.locator('#chat-feed')).toContainText('Ben went to Mom.');
  // Mom's name tag hangs over her on Ben's screen.
  await expect(ben.locator('.nametag', { hasText: 'Mom' })).toBeVisible();
});

/** The page's simulation, loosely typed for the riding-together test. */
type Game = {
  walker: { x: number; y: number; z: number };
  mode: string;
  notice: string;
  passenger: { driver: string; seat: number; eye: { x: number; z: number } } | null;
  current?: { physics: { speed: number } };
  entryPoint(id: string, side: number): { x: number; y: number; z: number };
  nearby(): string | undefined;
};
const game = (page: Page) => page.evaluate(() => {
  const g = (window as unknown as { simulator: { game: Game } }).simulator.game;
  return { mode: g.mode, notice: g.notice, passenger: g.passenger && { driver: g.passenger.driver, seat: g.passenger.seat, eye: { x: g.passenger.eye.x, z: g.passenger.eye.z } }, nearby: g.nearby() ?? null, walker: { ...g.walker } };
});
/** Stands the player beside a door of their own copy of a fleet vehicle (side -1 is the driver's). */
const standBy = (page: Page, id: string, side: number) =>
  page.evaluate(([id, side]) => {
    const g = (window as unknown as { simulator: { game: Game } }).simulator.game;
    Object.assign(g.walker, g.entryPoint(id as string, side as number));
  }, [id, side] as const);

test('two players ride in one car: the second gets in beside the driver, rides along and gets out', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  // Both play by touch: a captured mouse would let go (and pause) as the other page comes to the front.
  // Names no earlier test used (their seats wait 60 s, so a reused name gets a number).
  const gus = await joinAs(browser, 'Gus', 'touch');
  const kim = await joinAs(browser, 'Kim', 'touch');
  const gusId = await gus.evaluate(() => (window as unknown as { simulator: { lobby: { client: { id: string } } } }).simulator.lobby.client.id);
  for (const page of [gus, kim]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }

  // Where the Audi's passenger door is: Kim's own copy goes once Gus drives it.
  const door = await kim.evaluate(() => (window as unknown as { simulator: { game: Game } }).simulator.game.entryPoint('rs6', 1));
  // Gus gets into the Audi at the wheel.
  await gus.bringToFront();
  await standBy(gus, 'rs6', -1);
  await expect.poll(async () => (await game(gus)).nearby).toBe('rs6');
  await gus.keyboard.press('KeyE');
  await expect.poll(async () => (await game(gus)).mode).toBe('rs6');

  // Kim walks up to the passenger door: Gus's Audi is offered, ahead of Kim's own parked copy.
  await kim.bringToFront();
  await expect.poll(() => seen(kim, 'Gus'), { timeout: 30_000 }).not.toBeNull();
  await kim.evaluate((door) => Object.assign((window as unknown as { simulator: { game: Game } }).simulator.game.walker, door), door);
  await expect.poll(async () => (await game(kim)).nearby, { timeout: 30_000 }).toBe('ride:' + gusId);
  await expect(kim.locator('#prompt')).toContainText('Audi RS 6 Avant with Gus');
  await kim.keyboard.press('KeyE');
  await expect.poll(async () => (await game(kim)).mode).toBe('passenger');
  expect((await game(kim)).passenger).toMatchObject({ driver: gusId, seat: 1 });
  await expect(kim.locator('#prompt')).toContainText('Riding with Gus');
  // One Audi on Kim's screen: Gus's. Kim's own copy of the town's Audi is set aside while Gus drives it.
  await expect
    .poll(() => kim.evaluate(() => (window as unknown as { simulator: { game: { isElsewhere(id: string): boolean } } }).simulator.game.isElsewhere('rs6')), { timeout: 30_000 })
    .toBe(true);
  // Gus hears about it.
  await gus.bringToFront();
  await expect.poll(async () => (await game(gus)).notice, { timeout: 30_000 }).toBe('Kim hopped in');

  // Gus drives off; Kim goes along, in the seat beside the driver.
  const parked = (await game(kim)).walker;
  await gus.keyboard.down('KeyW');
  await expect
    .poll(async () => {
      const k = (await game(kim)).walker;
      return Math.hypot(k.x - parked.x, k.z - parked.z);
    }, { timeout: 60_000 })
    .toBeGreaterThan(10);
  await gus.keyboard.up('KeyW');
  await gus.keyboard.down('Space');
  await expect.poll(() => gus.evaluate(() => Math.abs((window as unknown as { simulator: { game: Game } }).simulator.game.current!.physics.speed)), { timeout: 60_000 }).toBeLessThan(0.5);
  await gus.keyboard.up('Space');
  const car = (await seen(kim, 'Gus'))!;
  expect(Math.hypot((await game(kim)).walker.x - car.x, (await game(kim)).walker.z - car.z)).toBeLessThan(4);

  // Kim gets out beside the car, on foot.
  await kim.bringToFront();
  await kim.keyboard.press('KeyE');
  await expect.poll(async () => (await game(kim)).mode).toBe('foot');
  const out = (await game(kim)).walker;
  expect(Math.hypot(out.x - car.x, out.z - car.z)).toBeLessThan(5);

  // Gus gets out: the Audi is back on Kim's screen, where Gus left it.
  await gus.bringToFront();
  await gus.keyboard.press('KeyE');
  await expect.poll(async () => (await game(gus)).mode).toBe('foot');
  await kim.bringToFront();
  const audi = () =>
    kim.evaluate(() => {
      const g = (window as unknown as { simulator: { game: { isElsewhere(id: string): boolean; entry(id: string): { physics: { body: { position: { x: number; z: number } } } } | undefined } } }).simulator.game;
      const p = g.isElsewhere('rs6') ? null : g.entry('rs6')?.physics.body.position;
      return p ? { x: p.x, z: p.z } : null;
    });
  await expect.poll(audi, { timeout: 30_000 }).not.toBeNull();
  const back = (await audi())!;
  expect(Math.hypot(back.x - car.x, back.z - car.z)).toBeLessThan(4);
});

test('the host sets the time of day and the weather for everyone', async ({ browser }) => {
  type Sim = { clock: { hour: number }; sky: () => { hour: number; lightsOn: boolean }; weather: { setting: string } };
  const host = await joinAs(browser, 'Ada', 'touch');
  const guest = await joinAs(browser, 'Tom', 'touch');
  const hour = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.hour);
  // One clock: the same hour on both screens.
  await expect.poll(async () => Math.abs((await hour(host)) - (await hour(guest)))).toBeLessThan(0.05);
  const choose = (page: Page, name: string, value: string) =>
    page.evaluate(
      ([name, value]) => {
        const select = document.querySelector(`#settings select[name="${name}"]`) as HTMLSelectElement;
        select.value = value;
        select.dispatchEvent(new Event('input'));
      },
      [name, value],
    );
  await choose(host, 'time', 'night');
  await choose(host, 'weather', 'stormy');
  await expect.poll(() => guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().hour)).toBe(23);
  expect(await guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().lightsOn)).toBe(true);
  await expect.poll(() => guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.weather.setting)).toBe('stormy');
  await expect(guest.locator('#lobby')).toContainText('Ada set the time to night.');
  // The guest's own settings stay as they were, marked as the host's call.
  await expect(guest.locator('#settings select[name="time"]')).toHaveValue('cycle');
  expect(await guest.evaluate(() => document.body.classList.contains('sky-by-host'))).toBe(true);
  expect(await host.evaluate(() => document.body.classList.contains('sky-by-host'))).toBe(false);
  // The guest can't change it for everyone.
  await choose(guest, 'time', 'noon');
  await host.waitForTimeout(1000);
  expect(await host.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().hour)).toBe(23);
  expect(await guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().hour)).toBe(23);
  await choose(guest, 'time', 'cycle');
});

test('one town for everyone: two players see the same townspeople, and one knocked down falls for both', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Town = {
    game: { shared?: unknown; walker: { x: number; y: number; z: number } };
    traffic: { people: { id: number; x: number; z: number; doll: unknown; cycle: unknown; bench: unknown }[] };
    lobby: { client: { send: (m: unknown) => void } };
  };
  const una = await joinAs(browser, 'Una', 'touch');
  const vic = await joinAs(browser, 'Vic', 'touch');
  for (const page of [una, vic]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  // Both mirror the server's town.
  for (const page of [una, vic])
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { simulator: Town }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  // The townsperson nearest Una is the same one, in the same place, on Vic's screen.
  const person = await una.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Town }).simulator;
    const w = game.walker;
    const p = traffic.people
      .filter((q) => !q.doll && !q.cycle && !q.bench)
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    return { id: p.id, x: p.x, z: p.z };
  });
  const where = (page: Page, id: number) =>
    page.evaluate((id) => {
      const p = (window as unknown as { simulator: Town }).simulator.traffic.people.find((q) => q.id === id);
      return p ? { x: p.x, z: p.z, down: !!p.doll } : null;
    }, id);
  await expect
    .poll(async () => {
      const [a, b] = [await where(una, person.id), await where(vic, person.id)];
      return a && b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
    }, { timeout: 30_000 })
    .toBeLessThan(2);
  // Una's car hits them (as her device reports it): they fall on Vic's screen too.
  await una.evaluate((id) => {
    const { game, traffic, lobby } = (window as unknown as { simulator: Town }).simulator;
    const p = traffic.people.find((q) => q.id === id)!;
    Object.assign(game.walker, { x: p.x + 3, z: p.z });
    setTimeout(() => lobby.client.send({ t: 'town', e: { k: 'struck', on: 'person', id, v: [12, 0, 0] } }), 400);
  }, person.id);
  await expect.poll(async () => (await where(vic, person.id))?.down, { timeout: 30_000 }).toBe(true);
});
