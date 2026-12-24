import { skipDrawing, waitForPlay } from './controls';
import { spawn, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { expect as baseExpect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

// These tests run the real LAN server (npm run lan's script) on spare ports, serving the
// built game from LAN_OUT_DIR (dist by default), and seat players from separate browser
// contexts, as separate iPads would be.
// Chromium on macOS draws each page in software, so two players at once take minutes.
// Each test stands alone, so CI can split the file between jobs ('default' mode would keep it
// whole) and retry only a failed test, on a fresh server. With the config's single worker, a
// run still goes in order on one LAN server.
test.describe.configure({ mode: 'parallel', timeout: 360_000 });
// Under load (another session's browsers, or CI's few cores) a page drawn in software can go
// several seconds without answering, so a check waits up to 30 s here, not the usual 5.
const expect = baseExpect.configure({ timeout: 30_000 });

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
  test.setTimeout(120_000);
  const port = await freePort(),
    setupPort = await freePort();
  base = `https://localhost:${port}`;
  server = spawn('node', ['scripts/lan.mjs'], {
    // A party save of the tests' own, so the family's isn't touched.
    env: { ...process.env, LAN_PORT: String(port), LAN_SETUP_PORT: String(setupPort), LAN_OUT_DIR: process.env.LAN_OUT_DIR ?? 'dist', LAN_PARTY_FILE: join(tmpdir(), `anything-simulator-e2e-party-${port}.json`) },
    stdio: 'pipe',
  });
  let log = '';
  server.stdout?.on('data', (d) => (log += d));
  server.stderr?.on('data', (d) => (log += d));
  const end = Date.now() + 110_000;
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
  // Smaller pages than the usual 1280×720: two pages drawn in software (as on CI) at once
  // run the game slower than real time, since each frame advances it at most 0.1 s.
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 960, height: 540 } });
  contexts.push(context);
  return context;
}
test.afterEach(async () => {
  for (const context of contexts.splice(0)) {
    // Give up each seat first. A seat only dropped waits 60 s for its player, and the host's
    // seat stays the host while it waits, so the next test's first player wouldn't be host.
    for (const page of context.pages())
      await page
        .evaluate(() => {
          type Client = { id: string | null; leave(): void };
          const client = (window as unknown as { simulator?: { lobby?: { client?: Client | null } } }).simulator?.lobby?.client;
          if (client?.id) client.leave();
        })
        .catch(() => {});
    await context.close();
  }
});

async function joinAs(browser: Browser, name: string, input: 'mouse' | 'touch' = 'mouse', draw = true): Promise<Page> {
  const context = await newContext(browser);
  const page = await context.newPage();
  await page.goto(base + '/?quality=low&input=' + input);
  // The second player's page loads the map while the first's already runs the game, both drawn
  // in software on CI's few cores: give it time.
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 90_000 });
  if (!draw) await skipDrawing(page);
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
  await waitForPlay(page);
  await page.getByRole('button', { name: 'Join game' }).click();
  const field = page.getByRole('textbox', { name: 'Your name' });
  await field.fill('Leo');
  await field.press('Enter');
  await expect(page.locator('#lobby')).toContainText('Leo');
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.reload();
  await waitForPlay(page);
  await page.getByRole('button', { name: 'Join game' }).click();
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Leo');
  await expect(players(page).filter({ hasText: 'Leo' })).toHaveCount(1);
});

test('a copy of the game without the server shows no Join game', async ({ page }) => {
  await page.goto('/?quality=low');
  await waitForPlay(page);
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
  // Chromium refuses mouse capture here (see above), so both play by touch there. New names
  // in each test, so a seat an earlier test failed to give up can't make one a "Mom 2".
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
  // Drawn in software, Mom's page takes the Enter and sends late (3.6 s to reach the server in
  // one run), and the line comes back as late: give it the time the other network checks get.
  await expect(mom.locator('#chat-feed')).toContainText('Mom: come here ben', { timeout: 30_000 });
  await expect(ben.getByRole('log', { name: 'Chat' })).toContainText('Mom: come here ben', { timeout: 30_000 });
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

test('friends off the minimap get a tab outside its frame with how far they are', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  // Co-op, before a game starts: everyone is a friend. Both play by touch (see above).
  const kim = await joinAs(browser, 'Kim', 'touch');
  const ola = await joinAs(browser, 'Ola', 'touch');
  for (const page of [kim, ola]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  const put = (page: Page, p: { x?: number; z?: number; yaw?: number }) =>
    page.evaluate((p) => Object.assign((window as unknown as Sim).simulator.game.walker, p), p);
  // Ola goes 400 m east of Kim: far off a minimap on foot, about 200 m across. Both face
  // north, so on the heading-up minimap east is to the right.
  const k = await where(kim);
  await put(kim, { yaw: 0 });
  await put(ola, { x: k.x + 400, z: k.z, yaw: 0 });
  const tag = (page: Page, name: string) => page.locator('.map .map-edge-tag', { hasText: name });
  await expect(tag(kim, 'Ola')).toHaveText(/^Ola\s*0\.[23] mi$/, { timeout: 30_000 });
  await expect(tag(ola, 'Kim')).toHaveText(/^Kim\s*0\.[23] mi$/, { timeout: 30_000 });
  // Kim's tab for Ola stands outside the panel's right side, level with the minimap's middle;
  // Ola's for Kim outside its left side.
  for (const [page, name, side] of [
    [kim, 'Ola', 'right'],
    [ola, 'Kim', 'left'],
  ] as const) {
    const panel = (await page.locator('.map').boundingBox())!,
      map = (await page.locator('#map').boundingBox())!,
      box = (await tag(page, name).boundingBox())!;
    if (side === 'right') expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width);
    else expect(box.x + box.width).toBeLessThanOrEqual(panel.x);
    expect(box.height).toBeGreaterThan(box.width);
    expect(box.y).toBeLessThan(map.y + map.height / 2);
    expect(box.y + box.height).toBeGreaterThan(map.y + map.height / 2);
  }
  await kim.screenshot({ path: test.info().outputPath('edge-tag.png') });
  // Ola comes back beside Kim: her dot is on the minimap, so the tab goes.
  await put(ola, { x: k.x + 5, z: k.z });
  await expect(tag(kim, 'Ola')).toHaveCount(0, { timeout: 30_000 });
});

/** The page's simulation, loosely typed for the riding-together test. */
type Game = {
  walker: { x: number; y: number; z: number };
  mode: string;
  notice: string;
  movingExit: string | null;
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
  // Names no earlier test used, in case one of their seats is still waiting for its player.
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
  await expect(kim.locator('#prompt')).toContainText('RS Wagon with Gus');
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
  // Each lists the other under Aboard (specs/08-player-and-carjacking.md#whos-aboard): Gus lists Kim, and Kim lists Gus as driving.
  await expect(gus.getByRole('list', { name: 'Aboard' })).toContainText('Kim', { timeout: 30_000 });
  await expect(kim.getByRole('list', { name: 'Aboard' })).toContainText('Gus (driving)', { timeout: 30_000 });

  // Gus drives off; Kim goes along, in the seat beside the driver.
  const parked = (await game(kim)).walker;
  await gus.keyboard.down('KeyW');
  await expect
    .poll(async () => {
      const k = (await game(kim)).walker;
      return Math.hypot(k.x - parked.x, k.z - parked.z);
    }, { timeout: 60_000 })
    .toBeGreaterThan(10);
  // Kim hears the Audi's engine running, as Gus does.
  const engine = await kim.evaluate(() => (window as unknown as { simulator: { audio: { last: { engine: { gain: number; rpm: number } } | null } } }).simulator.audio.last?.engine ?? null);
  expect(engine?.gain ?? 0).toBeGreaterThan(0);
  expect(engine?.rpm ?? 0).toBeGreaterThan(0);
  await gus.keyboard.up('KeyW');
  await gus.keyboard.down('Space');
  await expect.poll(() => gus.evaluate(() => Math.abs((window as unknown as { simulator: { game: Game } }).simulator.game.current!.physics.speed)), { timeout: 60_000 }).toBeLessThan(0.5);
  // Keep the brake on until the stop reaches Kim. A moving exit needs two presses.
  const movingExit = (page: Page) => page.evaluate(() => (window as unknown as { simulator: { game: Game } }).simulator.game.movingExit);
  await kim.bringToFront();
  await expect.poll(() => movingExit(kim)).toBeNull();
  expect((await game(kim)).mode).toBe('passenger');
  const car = (await seen(kim, 'Gus'))!;
  expect(Math.hypot((await game(kim)).walker.x - car.x, (await game(kim)).walker.z - car.z)).toBeLessThan(4);

  // Kim gets out beside the car, on foot.
  await kim.keyboard.press('KeyE');
  await expect.poll(async () => (await game(kim)).mode).toBe('foot');
  const out = (await game(kim)).walker;
  await expect(kim.locator('#aboard')).toBeHidden();
  expect(Math.hypot(out.x - car.x, out.z - car.z)).toBeLessThan(5);

  // Gus gets out: the Audi is back on Kim's screen, where Gus left it.
  await gus.bringToFront();
  await gus.keyboard.up('Space');
  await expect.poll(() => movingExit(gus)).toBeNull();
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

test('two players get into one car at once: the one the server didn’t give it to is put out beside it', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Sim = {
    game: Game & { shared?: unknown; enterVehicle(id: string): boolean; isElsewhere(id: string): boolean; entry(id: string): { physics: { body: { position: { x: number; z: number } } } } | undefined };
    lobby: { client: { view: { vehicles: { id: string; by: string | null }[] } | null } };
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const lia = await joinAs(browser, 'Lia', 'touch');
  const max = await joinAs(browser, 'Max', 'touch');
  for (const page of [lia, max]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [lia, max]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);

  // Both get into the Audi at the wheel at the same moment, each on their own copy.
  for (const page of [lia, max]) await standBy(page, 'rs6', -1);
  const getIn = (page: Page) =>
    sim(page, () => {
      const g = (window as unknown as { simulator: Sim }).simulator.game;
      return !g.isElsewhere('rs6') && g.enterVehicle('rs6');
    });
  expect(await Promise.all([getIn(lia), getIn(max)])).toEqual([true, true]);
  // The server gives it to one of them; the other's next frames hear so, and they're out beside it,
  // told who has it, and see the winner's.
  const ids = await Promise.all([lia, max].map((page) => page.evaluate(() => (window as unknown as { simulator: { lobby: { client: { id: string } } } }).simulator.lobby.client.id)));
  const holder = () => sim(lia, () => (window as unknown as { simulator: Sim }).simulator.lobby.client.view?.vehicles.find((v) => v.id === 'rs6')?.by ?? null);
  await expect.poll(holder, { timeout: 30_000 }).not.toBeNull();
  const won = ids.indexOf((await holder())!);
  expect(won).toBeGreaterThanOrEqual(0);
  const [winner, loser] = won === 0 ? [lia, max] : [max, lia];
  await loser.bringToFront();
  await expect.poll(async () => (await game(loser)).mode, { timeout: 30_000 }).toBe('foot');
  expect((await game(loser)).notice).toBe(`${won === 0 ? 'Lia' : 'Max'} got in first`);
  await expect.poll(() => sim(loser, () => (window as unknown as { simulator: Sim }).simulator.game.isElsewhere('rs6')), { timeout: 30_000 }).toBe(true);
  // Out beside where the car stood, not somewhere else.
  const walker = (await game(loser)).walker;
  const car = await sim(winner, () => (window as unknown as { simulator: Sim }).simulator.game.entryPoint('rs6', -1));
  expect(Math.hypot(walker.x - car.x, walker.z - car.z)).toBeLessThan(6);
  // The winner drives on: still theirs, on their screen and at the server.
  await winner.bringToFront();
  expect((await game(winner)).mode).toBe('rs6');
  expect(await holder()).toBe(ids[won]);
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
        const select = document.querySelector(`select[name="${name}"][form="settings"]`) as HTMLSelectElement;
        select.value = value;
        select.dispatchEvent(new Event('input'));
      },
      [name, value],
    );
  await choose(host, 'time', 'night');
  await choose(host, 'weather', 'stormy');
  // The guest's page, behind the host's and drawn in software, can take a while to draw a frame.
  await expect.poll(() => guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().hour), { timeout: 30_000 }).toBe(23);
  expect(await guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().lightsOn)).toBe(true);
  await expect.poll(() => guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.weather.setting), { timeout: 30_000 }).toBe('stormy');
  await expect(guest.locator('#lobby')).toContainText('Ada set the time to night.');
  // The guest's own settings stay as they were, marked as the host's call.
  await expect(guest.locator('#time-of-day')).toHaveValue('cycle');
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
    lobby: { client: { send: (m: unknown) => void; town: import('../../src/net/town-net').TownFeed } };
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
  // A pedestrian can leave the snapshot while the second player loads. Pick the nearest
  // eligible walker from the current shared town each time, then keep that ID for the hit.
  const nearest = () => una.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Town }).simulator;
    if (!game.shared) return null;
    const w = game.walker;
    const p = traffic.people
      .filter((q) => !q.doll && !q.cycle && !q.bench)
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    return p ? { id: p.id, x: p.x, z: p.z } : null;
  });
  const where = (page: Page, id: number) =>
    page.evaluate((id) => {
      const { game, traffic } = (window as unknown as { simulator: Town }).simulator;
      if (!game.shared) return null;
      const p = traffic.people.find((q) => q.id === id);
      return p ? { x: p.x, z: p.z, down: !!p.doll } : null;
    }, id);
  let personId!: number;
  await expect
    .poll(async () => {
      const a = await nearest();
      if (!a) return Infinity;
      personId = a.id;
      const b = await where(vic, personId);
      return b && !b.down ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
    }, { timeout: 30_000 })
    .toBeLessThan(2);
  // Two reads between packets must not double up any of the people
  // temporarily kept after leaving the server's visible range.
  const sample = await una.evaluate(() => {
    const { town } = (window as unknown as { simulator: Town }).simulator.lobby.client;
    const frames = [town.at(town.newest), town.at(town.newest + 0.01)];
    return frames.every(s => s && s.people.length > 0 && new Set(s.people.map(p => p.i)).size === s.people.length);
  });
  expect(sample).toBe(true);
  // Una's car hits them (as her device reports it): they fall on Vic's screen too.
  await una.evaluate((id) => {
    const { game, traffic, lobby } = (window as unknown as { simulator: Town }).simulator;
    const p = traffic.people.find((q) => q.id === id)!;
    Object.assign(game.walker, { x: p.x + 3, z: p.z });
    setTimeout(() => lobby.client.send({ t: 'town', e: { k: 'struck', on: 'person', id, v: [12, 0, 0] } }), 400);
  }, personId);
  await expect.poll(async () => (await where(vic, personId))?.down, { timeout: 30_000 }).toBe(true);
});

test("what one player fires shows on the other's screen, and a gun held up doesn't cost the shared town", async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Fx = {
    game: { shared?: unknown; walker: { x: number; y: number; z: number; yaw: number } };
    othersFx: { played: { shots: number; lastShot: string | null } };
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const ann = await joinAs(browser, 'Ann', 'touch');
  const cal = await joinAs(browser, 'Cal', 'touch');
  for (const page of [ann, cal]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [ann, cal]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Fx }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  // Cal stands 8 m in front of Ann.
  const spot = await sim(ann, () => {
    const w = (window as unknown as { simulator: Fx }).simulator.game.walker;
    return { x: w.x - Math.sin(w.yaw) * 8, y: w.y, z: w.z - Math.cos(w.yaw) * 8 };
  });
  await cal.evaluate((p) => Object.assign((window as unknown as { simulator: Fx }).simulator.game.walker, p), spot);
  // Ann draws her pistol and holds it up a while (it used to drop her out of the shared town).
  await ann.bringToFront();
  await ann.getByRole('button', { name: 'Actions' }).click();
  await ann.getByRole('menuitem', { name: 'Weapons' }).click();
  await ann.getByRole('menuitem', { name: 'Pistol' }).click();
  const fire = ann.getByRole('button', { name: 'Fire' });
  await expect(fire).toBeVisible();
  await ann.waitForTimeout(3000);
  expect(await sim(ann, () => !!(window as unknown as { simulator: Fx }).simulator.game.shared)).toBe(true);
  // She fires: Cal's screen shows the shot.
  await fire.hover();
  await ann.mouse.down();
  await ann.waitForTimeout(400);
  await ann.mouse.up();
  await expect.poll(() => sim(cal, () => (window as unknown as { simulator: Fx }).simulator.othersFx.played.shots), { timeout: 30_000 }).toBeGreaterThan(0);
  expect(await sim(cal, () => (window as unknown as { simulator: Fx }).simulator.othersFx.played.lastShot)).toBe('pistol');
  for (const page of [ann, cal]) expect(await sim(page, () => !!(window as unknown as { simulator: Fx }).simulator.game.shared)).toBe(true);
});

test("one player's bat swings, punches, recoil, reloads, aim and binoculars show on the other's screen", async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Moves = { swing: number; recoil: number; reload: number; aim: number; punch: number; binoculars: number };
  type Sim = {
    game: { shared?: unknown; walker: { x: number; y: number; z: number; yaw: number }; toggleBinoculars(): void };
    othersFx: { played: { swings: number } };
    remotes: { drew: Moves };
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const drew = (page: Page) => sim(page, () => ({ ...(window as unknown as { simulator: Sim }).simulator.remotes.drew }));
  const ann = await joinAs(browser, 'Ann', 'touch');
  const cal = await joinAs(browser, 'Cal', 'touch');
  for (const page of [ann, cal]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [ann, cal]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  // Cal stands 6 m in front of Ann, watching.
  const spot = await sim(ann, () => {
    const w = (window as unknown as { simulator: Sim }).simulator.game.walker;
    return { x: w.x - Math.sin(w.yaw) * 6, y: w.y, z: w.z - Math.cos(w.yaw) * 6 };
  });
  await cal.evaluate((p) => Object.assign((window as unknown as { simulator: Sim }).simulator.game.walker, p), spot);
  await ann.bringToFront();
  const pick = async (weapon: string) => {
    await ann.getByRole('button', { name: 'Actions' }).click();
    await ann.getByRole('menuitem', { name: 'Weapons' }).click();
    await ann.getByRole('menuitem', { name: weapon }).click();
  };
  const tap = async (name: string, hold = 300) => {
    await ann.getByRole('button', { name, exact: true }).hover();
    await ann.mouse.down();
    await ann.waitForTimeout(hold);
    await ann.mouse.up();
  };
  // A punch with nothing in hand, then a bat swing.
  await tap('Punch');
  await expect.poll(async () => (await drew(cal)).punch, { timeout: 30_000 }).toBeGreaterThan(0);
  await pick('Bat');
  await tap('Swing');
  await expect.poll(async () => (await drew(cal)).swing, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(await sim(cal, () => (window as unknown as { simulator: Sim }).simulator.othersFx.played.swings)).toBeGreaterThanOrEqual(2);
  // The pistol: a shot kicks it back, aiming raises it, and a reload dips it.
  await pick('Pistol');
  await tap('Fire', 200);
  await expect.poll(async () => (await drew(cal)).recoil, { timeout: 30_000 }).toBeGreaterThan(0);
  await tap('Aim', 100);
  await expect.poll(async () => (await drew(cal)).aim, { timeout: 30_000 }).toBeGreaterThan(0);
  await tap('Aim', 100);
  await tap('Reload', 100);
  await expect.poll(async () => (await drew(cal)).reload, { timeout: 30_000 }).toBeGreaterThan(0);
  // Binoculars up, both hands at the eyes.
  await pick('Put away');
  await ann.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.toggleBinoculars());
  await expect.poll(async () => (await drew(cal)).binoculars, { timeout: 30_000 }).toBeGreaterThan(0);
  await ann.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.toggleBinoculars());
  // She cheers from the hand menu, and Cal sees it.
  await ann.getByRole('button', { name: 'Emotes' }).click();
  await ann.getByRole('menuitem', { name: 'Cheer' }).click();
  await expect.poll(async () => ((await drew(cal)) as unknown as { emotes: Record<string, number> }).emotes.cheer ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
  // What she's up to shows before her name: typing in the chat, then knocked out. Her fighting
  // downtown may have had the police called on her or set them after her: call them off.
  await ann.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    game.wanted?.callOff(game);
  });
  const tag = cal.locator('.nametag', { hasText: 'Ann' });
  await expect(tag).toHaveText('Ann');
  await ann.getByRole('button', { name: 'Menu' }).click();
  await ann.getByRole('menu', { name: 'Options' }).getByRole('menuitem', { name: 'Chat' }).click();
  await expect(tag).toHaveText('💬 Ann', { timeout: 30_000 });
  await ann.keyboard.press('Escape');
  await ann.evaluate(() => (window as unknown as { simulator: { game: { hurt(n: number, unguarded?: boolean): void } } }).simulator.game.hurt(500, true));
  await expect(tag).toHaveText('💫 Ann', { timeout: 30_000 });
});

test("a friend's car dents, smokes and burns on your screen as it does on theirs", async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Damage = { id: string; dents: number; smoke: string | null }[];
  type Sim = {
    game: { shared?: unknown; current: { condition: number; burning?: number; dents: { point: number[]; normal: number[]; depth: number }[] } | null; walker: { x: number; y: number; z: number; yaw: number } };
    remotes: { damage(): Damage };
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const ann = await joinAs(browser, 'Ann', 'touch');
  const cal = await joinAs(browser, 'Cal', 'touch');
  for (const page of [ann, cal]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [ann, cal]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  // Ann gets into her car; Cal stands beside her.
  await ann.bringToFront();
  await standBy(ann, 'rs6', -1);
  await expect.poll(() => sim(ann, () => (window as unknown as { simulator: { game: { nearby(): string | null } } }).simulator.game.nearby()), { timeout: 30_000 }).toBe('rs6');
  await ann.keyboard.press('KeyE');
  await expect.poll(() => sim(ann, () => !!(window as unknown as { simulator: Sim }).simulator.game.current), { timeout: 30_000 }).toBe(true);
  const spot = await sim(ann, () => {
    const w = (window as unknown as { simulator: Sim }).simulator.game.walker;
    return { x: w.x + 4, y: w.y, z: w.z };
  });
  await cal.evaluate((p) => Object.assign((window as unknown as { simulator: Sim }).simulator.game.walker, p), spot);
  // Her car takes a dent and smokes.
  await ann.evaluate(() => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.current!;
    car.condition = 20;
    car.dents.push({ point: [0.6, 0.6, -1.4], normal: [-1, 0, 0], depth: 0.08 });
  });
  const theirs = () => sim(cal, () => (window as unknown as { simulator: Sim }).simulator.remotes.damage()[0] ?? null);
  await expect.poll(async () => (await theirs())?.dents ?? 0, { timeout: 30_000 }).toBe(1);
  await expect.poll(async () => (await theirs())?.smoke ?? null, { timeout: 30_000 }).toBe('smoke');
  // It catches fire.
  await ann.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.current!.burning = 60;
  });
  await expect.poll(async () => (await theirs())?.smoke ?? null, { timeout: 30_000 }).toBe('fire');
});

test("a friend's own car stays where they get out of it, as they left it, on your screen", async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    remotes: import('../../src/engine/remote-players').RemotePlayers;
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const ivy = await joinAs(browser, 'Ivy', 'touch');
  const jon = await joinAs(browser, 'Jon', 'touch');
  for (const page of [ivy, jon]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [ivy, jon]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  // Ivy gets into her own car, which takes a beating; Jon stands nearby.
  await ivy.bringToFront();
  const mine = await sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.game.layout.yours);
  await standBy(ivy, mine, -1);
  await expect.poll(() => sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.game.nearby()), { timeout: 30_000 }).toBe(mine);
  await ivy.keyboard.press('KeyE');
  await expect.poll(() => sim(ivy, () => !!(window as unknown as { simulator: Sim }).simulator.game.current), { timeout: 30_000 }).toBe(true);
  const spot = await sim(ivy, () => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.current!.condition = 20;
    const p = game.current!.physics.body.position;
    return { x: p.x + 8, y: p.y, z: p.z };
  });
  await jon.evaluate((p) => Object.assign((window as unknown as { simulator: Sim }).simulator.game.walker, p), spot);
  await expect.poll(() => sim(jon, () => (window as unknown as { simulator: Sim }).simulator.remotes.damage().length), { timeout: 30_000 }).toBe(1);
  // She dresses it while driving, as at a garage.
  await sim(ivy, () => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.fit(game.current!, { look: { stripe: 'flames', plate: 'IVY 1' } });
  });
  // Long enough for a few updates of it to go out.
  await ivy.waitForTimeout(2000);
  // She gets out: on Jon's screen it stays, smoking, where she left it.
  await ivy.keyboard.press('KeyE');
  await expect.poll(() => sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.game.mode), { timeout: 30_000 }).toBe('foot');
  await expect.poll(() => sim(jon, () => (window as unknown as { simulator: Sim }).simulator.remotes.leftVehicles().length), { timeout: 30_000 }).toBe(1);
  const left = await sim(jon, () => (window as unknown as { simulator: Sim }).simulator.remotes.leftVehicles()[0]);
  expect(Math.hypot(left.x - (spot.x - 8), left.z - spot.z)).toBeLessThan(3);
  expect(left.smoke).toBe('smoke');
  expect(left.look).toBe('00460-IVY 1');
  // Back in it, it's hers to drive again: drawn as she drives it, not left behind. Then out again.
  // Traffic may have nudged it as she got out: she can get in once it's still.
  await expect.poll(() => sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.game.nearby()), { timeout: 30_000 }).toBe(mine);
  await ivy.keyboard.press('KeyE');
  await expect.poll(() => sim(jon, () => (window as unknown as { simulator: Sim }).simulator.remotes.leftVehicles().length), { timeout: 30_000 }).toBe(0);
  await ivy.keyboard.press('KeyE');
  await expect.poll(() => sim(jon, () => (window as unknown as { simulator: Sim }).simulator.remotes.leftVehicles().length), { timeout: 30_000 }).toBe(1);
  // Jon sets off a blast beside it: her car takes it on her screen, and burns on his.
  await jon.evaluate((at) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    game.blast(new V3(at.x + 2, 0.5 + game.walker.y, at.z), { damage: 400, radius: 9, shove: 14 });
  }, left);
  await expect.poll(() => sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.game.entry((window as unknown as { simulator: Sim }).simulator.game.layout.yours)!.condition), { timeout: 30_000 }).toBeLessThan(20);
  await expect.poll(async () => (await sim(jon, () => (window as unknown as { simulator: Sim }).simulator.remotes.leftVehicles()[0]?.smoke ?? null)), { timeout: 30_000 }).not.toBe('smoke');
});

test('you hear a friend walk past you, and grunt when they are hurt', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    audio: { state: { samples: number; recent: string[] } };
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const ada = await joinAs(browser, 'Ada', 'touch');
  const bo = await joinAs(browser, 'Bo', 'touch');
  for (const page of [ada, bo]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [ada, bo]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  await expect.poll(() => sim(bo, () => (window as unknown as { simulator: Sim }).simulator.audio.state.samples), { timeout: 60_000 }).toBeGreaterThan(20);
  // Bo stands still beside the road; Ada walks past him, 3 m off, at 2 m/s.
  const spot = await sim(bo, () => {
    const w = (window as unknown as { simulator: Sim }).simulator.game.walker;
    return { x: w.x, y: w.y, z: w.z };
  });
  // Moved from here, a step at a time: a page in the background runs its own timers slowly.
  const steps = () => sim(bo, () => (window as unknown as { simulator: Sim }).simulator.audio.state.recent.filter((n) => n.startsWith('step')).length);
  for (let t = 0; t <= 6; t += 0.2) {
    await ada.evaluate(({ p, t }) => Object.assign((window as unknown as { simulator: Sim }).simulator.game.walker, { x: p.x - 6 + 2 * t, z: p.z + 3, y: p.y }), { p: spot, t });
    await ada.waitForTimeout(200);
  }
  await expect.poll(steps, { timeout: 30_000 }).toBeGreaterThan(2);
  // Hurt: Bo hears her grunt.
  await ada.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.lastHurt = game.time;
  });
  await expect.poll(() => sim(bo, () => (window as unknown as { simulator: Sim }).simulator.audio.state.recent.includes('hurtLow')), { timeout: 30_000 }).toBe(true);
});

test("a blast beside the police chasing a friend wears their cruiser down on the friend's screen, and you're wanted too", async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    othersFx: import('../../src/engine/remote-fx').RemoteFx;
  };
  const sim = <T,>(page: Page, f: () => T) => page.evaluate(f);
  const pat = await joinAs(browser, 'Pat', 'touch');
  const rex = await joinAs(browser, 'Rex', 'touch');
  for (const page of [pat, rex]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  for (const page of [pat, rex]) await expect.poll(() => sim(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  // The police are after Pat; Rex stands near her.
  await pat.bringToFront();
  await pat.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.wanted!.startChase(game);
  });
  await expect.poll(() => sim(pat, () => (window as unknown as { simulator: Sim }).simulator.game.wanted!.pursuers.length), { timeout: 60_000 }).toBeGreaterThan(0);
  const spot = await sim(pat, () => {
    const w = (window as unknown as { simulator: Sim }).simulator.game.walker;
    return { x: w.x + 4, y: w.y, z: w.z };
  });
  await rex.evaluate((p) => Object.assign((window as unknown as { simulator: Sim }).simulator.game.walker, p), spot);
  // A blast beside her cruiser, where Rex's screen draws it (once her updates bring it).
  let vid: string | null = null;
  await expect
    .poll(
      async () =>
        (vid = await rex.evaluate(() => {
          const { game, othersFx } = (window as unknown as { simulator: Sim }).simulator;
          const pose = othersFx.drawnEscorts()[0]?.pose;
          if (!pose) return null;
          // The game's own vector, from any vehicle's position.
          const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
          // Enough to wear it, not to wreck it: a wrecked cruiser leaves the chase and is gone
          // as soon as she can't see it, which made this pass or fail by where she looked.
          game.blast(new V3(pose.x + 3, pose.y + 0.5, pose.z), { damage: 80, radius: 9, shove: 14 });
          return pose.vid!;
        })),
      { timeout: 60_000 },
    )
    .not.toBeNull();
  // Pat's device wears it down.
  await expect
    .poll(
      () =>
        pat.evaluate((vid) => {
          // Any of her cruisers still about: chasing, in the roadblock, or leaving.
          const w = (window as unknown as { simulator: Sim }).simulator.game.wanted!;
          return w.cruisers().find((e) => e.id === vid)?.condition ?? 100;
        }, vid),
      { timeout: 30_000 },
    )
    .toBeLessThan(100);
  expect(await sim(rex, () => (window as unknown as { simulator: Sim }).simulator.game.wanted!.state)).toBe('chase');
});

test('capture the flag: both start at their bases, Red knocks Blue out, and Red captures Blue’s flag', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Spot = { x: number; z: number };
  type Sim = {
    game: { inMatch: boolean; walker: { x: number; y: number; z: number }; knockedOut: number; rivals?: { targets(x: number, z: number, r: number): { kind: string; hit(d: number, p: Spot, at: unknown, melee: boolean, w?: string): void }[] } };
    matchPlay: { geometry: { bases: { red: Spot; blue: Spot } } | null };
  };
  const sim = <T,>(page: Page, f: (s: Sim) => T) => page.evaluate(f as never) as Promise<T>;
  /** Has the chat had this line? (The lobby's log is hidden while playing.) */
  const said = (page: Page, text: string) =>
    page.evaluate((text) => (window as unknown as { simulator: { lobby: { client: { chat: { text: string }[] } } } }).simulator.lobby.client.chat.some((l) => l.text === text), text);
  const ivy = await joinAs(browser, 'Ivy', 'touch');
  const jon = await joinAs(browser, 'Jon', 'touch');
  // Whoever hosts now picks capture the flag; Ivy is Red and Jon Blue.
  const host = (await ivy.getByRole('combobox', { name: 'Game type' }).isEnabled()) ? ivy : jon;
  await host.getByRole('combobox', { name: 'Game type' }).selectOption('ctf');
  // Players still away from earlier tests may have been dealt in: pick the teams.
  await expect(row(ivy, 'Ivy')).toContainText(/Red|Blue/);
  if (!(await row(ivy, 'Ivy').textContent())!.includes('Red')) await ivy.getByRole('button', { name: 'Join Red' }).click();
  if (!(await row(jon, 'Jon').textContent())!.includes('Blue')) await jon.getByRole('button', { name: 'Join Blue' }).click();
  await expect(row(ivy, 'Ivy')).toContainText('Red');
  await expect(row(ivy, 'Jon')).toContainText('Blue');
  for (const page of [ivy, jon]) await page.getByRole('button', { name: 'Ready' }).click();
  await host.getByRole('button', { name: 'Start' }).click();
  for (const page of [ivy, jon]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Enter game' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await expect.poll(() => sim(page, () => (window as unknown as { simulator: Sim }).simulator.game.inMatch), { timeout: 30_000 }).toBe(true);
    await expect(page.locator('#scoreboard')).toContainText('Red 0');
  }
  // Each at their own base.
  const bases = (await sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.matchPlay.geometry!.bases))!;
  const at = (page: Page) => sim(page, () => (window as unknown as { simulator: Sim }).simulator.game.walker);
  const ivyAt = await at(ivy),
    jonAt = await at(jon);
  expect(Math.hypot(ivyAt.x - bases.red.x, ivyAt.z - bases.red.z)).toBeLessThan(26);
  expect(Math.hypot(jonAt.x - bases.blue.x, jonAt.z - bases.blue.z)).toBeLessThan(26);

  // Ivy's rifle finds Jon where her screen draws him: two hits put him down, and everyone hears who did it.
  await ivy.bringToFront();
  await expect
    .poll(() => sim(ivy, () => (window as unknown as { simulator: Sim }).simulator.game.rivals?.targets(0, 0, 1e6).length ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await sim(ivy, () => {
    const t = (window as unknown as { simulator: Sim }).simulator.game.rivals!.targets(0, 0, 1e6)[0];
    t.hit(70, { x: 1, z: 0 }, null, false, 'rifle');
    setTimeout(() => t.hit(70, { x: 1, z: 0 }, null, false, 'rifle'), 300);
  });
  await expect.poll(() => said(jon, 'Ivy knocked out Jon.'), { timeout: 60_000 }).toBe(true);

  // Ivy runs to Blue's base, takes the flag, and brings it home with hers there: a capture.
  const go = (p: Spot) =>
    ivy.evaluate((p) => {
      const g = (window as unknown as { simulator: Sim }).simulator.game;
      Object.assign(g.walker, { x: p.x, z: p.z });
    }, p);
  await go(bases.blue);
  await expect.poll(() => said(ivy, 'Ivy took the Blue flag!'), { timeout: 30_000 }).toBe(true);
  await go(bases.red);
  for (const page of [ivy, jon]) await expect(page.locator('#scoreboard')).toContainText('Red 1', { timeout: 30_000 });
  await ivy.screenshot({ path: test.info().outputPath('capture.png') });
});

test('co-op: two players share the story; one talks to Mayor Rosa and the other’s mission moves on', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Sim = { story: { finishTalk(id: string, game: unknown): void; progress: { step: string } }; game: unknown };
  const kay = await joinAs(browser, 'Kay', 'touch');
  const lou = await joinAs(browser, 'Lou', 'touch');
  // Earlier tests' players may still hold the host's seat for a minute after leaving, and their
  // match may still be on: the host (who sees Start or End game) ends it first.
  const hostPage = async () => {
    for (const page of [kay, lou])
      if ((await page.getByRole('button', { name: 'Start' }).isVisible()) || (await page.getByRole('button', { name: 'End game' }).isVisible())) return page;
    return null;
  };
  await expect.poll(hostPage, { timeout: 120_000 }).not.toBeNull();
  const host = (await hostPage())!;
  if (await host.getByRole('button', { name: 'End game' }).isVisible()) await host.getByRole('button', { name: 'End game' }).click();
  await expect(host.getByRole('combobox', { name: 'Game type' })).toBeEnabled();
  await host.getByRole('combobox', { name: 'Game type' }).selectOption('coop');
  for (const page of [kay, lou]) await page.getByRole('button', { name: 'Ready' }).click();
  await host.getByRole('button', { name: 'Start' }).click();
  for (const page of [kay, lou]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Enter game' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#objective')).toHaveText('Talk to Mayor Rosa at Lytton Square', { timeout: 30_000 });
  }
  // Kay finishes talking to the mayor: Lou's mission moves on too.
  await kay.evaluate(() => {
    const s = (window as unknown as { simulator: Sim }).simulator;
    s.story.finishTalk('mayor', s.game);
  });
  await lou.bringToFront();
  await expect(lou.locator('#objective')).toContainText('Check the monster sightings', { timeout: 30_000 });
  // Santa's rescue is the party's too (specs/48-seasons.md#santa): Kay talks to Juniper, and Lou's rescue moves on.
  type Rescue = { santa: { places: { juniper: { x: number; z: number } }; progress: { step: string }; action(at: { x: number; z: number }, season: string): { run(): string } | null } };
  await kay.evaluate(() => {
    const { santa } = (window as unknown as { simulator: Rescue }).simulator;
    santa.action(santa.places.juniper, 'winter')?.run();
  });
  await expect.poll(() => lou.evaluate(() => (window as unknown as { simulator: Rescue }).simulator.santa.progress.step), { timeout: 30_000 }).toBe('santa');
});

test('co-op: a knocked-out player waits, and a friend bends down and helps them up where they lie', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Walker = { x: number; y: number; z: number; tumble: { center: { x: number; y: number; z: number } } | null; getUp: number; help?: number; helpedUp?: boolean };
  type HelpGame = { walker: Walker; knockedOut: number; health: number; hurt(n: number, unguarded?: boolean): void; place(p: { x: number; z: number; yaw: number }): void };
  const sim = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as { simulator: { game: HelpGame } }).simulator.game;
      const t = g.walker.tumble;
      return { knockedOut: g.knockedOut, health: g.health, x: t ? t.center.x : g.walker.x, z: t ? t.center.z : g.walker.z, getUp: g.walker.getUp, help: g.walker.help ?? null, helpedUp: !!g.walker.helpedUp };
    });
  const ann = await joinAs(browser, 'Ann', 'touch');
  const ted = await joinAs(browser, 'Ted', 'touch');
  // As in the co-op test above: whoever is host ends any game still on and starts co-op.
  const hostPage = async () => {
    for (const page of [ann, ted])
      if ((await page.getByRole('button', { name: 'Start' }).isVisible()) || (await page.getByRole('button', { name: 'End game' }).isVisible())) return page;
    return null;
  };
  await expect.poll(hostPage, { timeout: 120_000 }).not.toBeNull();
  const host = (await hostPage())!;
  if (await host.getByRole('button', { name: 'End game' }).isVisible()) await host.getByRole('button', { name: 'End game' }).click();
  await expect(host.getByRole('combobox', { name: 'Game type' })).toBeEnabled();
  await host.getByRole('combobox', { name: 'Game type' }).selectOption('coop');
  for (const page of [ann, ted]) await page.getByRole('button', { name: 'Ready' }).click();
  await host.getByRole('button', { name: 'Start' }).click();
  for (const page of [ann, ted]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Enter game' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  await expect.poll(() => seen(ted, 'Ann'), { timeout: 30_000 }).not.toBeNull();

  // Ann is knocked out: she stays down, waiting for a friend.
  await ann.bringToFront();
  await ann.evaluate(() => (window as unknown as { simulator: { game: HelpGame } }).simulator.game.hurt(500, true));
  await expect(ann.locator('#prompt')).toContainText('Waiting for a friend to help you up', { timeout: 30_000 });
  await expect(ann.locator('#prompt')).toContainText('Jump to wake up downtown');
  await ann.waitForTimeout(4000);
  const down = await sim(ann);
  expect(down.knockedOut).toBeGreaterThan(0);

  // Ted stands beside her body: he's offered to help, and E bends him down to her.
  await ted.bringToFront();
  await ted.evaluate((at) => (window as unknown as { simulator: { game: HelpGame } }).simulator.game.place({ x: at.x + 1.4, z: at.z, yaw: Math.PI / 2 }), down);
  await expect(ted.locator('#prompt')).toContainText('Help Ann up', { timeout: 30_000 });
  await ted.keyboard.press('KeyE');
  await expect.poll(async () => (await sim(ted)).help, { timeout: 10_000 }).not.toBeNull();
  await expect(ted.locator('#prompt')).toContainText('Helping Ann up');

  // Ann comes to, rising where she lay with health, not downtown.
  await ann.bringToFront();
  await expect.poll(async () => (await sim(ann)).knockedOut, { timeout: 30_000 }).toBe(0);
  await expect.poll(async () => (await sim(ann)).getUp, { timeout: 30_000 }).toBe(1);
  const up = await sim(ann);
  expect(up.health).toBeGreaterThanOrEqual(50);
  expect(Math.hypot(up.x - down.x, up.z - down.z)).toBeLessThan(1);
  await expect(ann.locator('#prompt')).not.toContainText('Waiting for a friend');
});

test('Halloween together: one goes trick-or-treating, dusk falls for both with word in the chat, and the other can trick-or-treat too', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type House = { id: number; neighborhood: string | null; selfServe: boolean; smashed: boolean; door: { x: number; z: number }; yard: { x: number; z: number } };
  type Sim = {
    clock: { hour: number; season: string };
    game: { place(p: { x: number; z: number; yaw: number }): void; extraAction?: () => { label: string; run(): void } | null };
    autumn: { startTrickOrTreat(hood: string): void; halloweenHouses(): House[] };
  };
  const fay = await joinAs(browser, 'Fay', 'touch');
  const gus = await joinAs(browser, 'Gus', 'touch');
  // As in the co-op tests above: whoever is host ends any game still on and starts co-op.
  const hostPage = async () => {
    for (const page of [fay, gus])
      if ((await page.getByRole('button', { name: 'Start' }).isVisible()) || (await page.getByRole('button', { name: 'End game' }).isVisible())) return page;
    return null;
  };
  await expect.poll(hostPage, { timeout: 120_000 }).not.toBeNull();
  const host = (await hostPage())!;
  const guest = host === fay ? gus : fay;
  const hostName = host === fay ? 'Fay' : 'Gus';
  if (await host.getByRole('button', { name: 'End game' }).isVisible()) await host.getByRole('button', { name: 'End game' }).click();
  await expect(host.getByRole('combobox', { name: 'Game type' })).toBeEnabled();
  await host.getByRole('combobox', { name: 'Game type' }).selectOption('coop');
  for (const page of [fay, gus]) await page.getByRole('button', { name: 'Ready' }).click();
  await host.getByRole('button', { name: 'Start' }).click();
  for (const page of [fay, gus]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Enter game' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  // Both mirror the server's town (a friend's knock comes in with its snapshots).
  for (const page of [fay, gus]) {
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { simulator: { game: { shared?: unknown } } }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  }
  // The host makes it autumn, at noon, for everyone.
  await host.evaluate(() => {
    const radio = document.querySelector('input[name="season"][value="autumn"][form="settings"]') as HTMLInputElement;
    radio.checked = true;
    radio.dispatchEvent(new Event('input'));
    const time = document.querySelector('select[name="time"][form="settings"]') as HTMLSelectElement;
    time.value = 'noon';
    time.dispatchEvent(new Event('input'));
  });
  // The clock's hour and season are getters: read them, a spread copies nothing.
  const clockOf = (page: Page) =>
    page.evaluate(() => {
      const c = (window as unknown as { simulator: Sim }).simulator.clock;
      return { hour: c.hour, season: c.season };
    });
  await expect.poll(async () => { const c = await clockOf(guest); return `${c.season} ${Math.round(c.hour)}`; }, { timeout: 30_000 }).toBe('autumn 12');

  // A door in Tam Valley that someone answers, and a spot on its path; both players stand there.
  const house = await host.evaluate(() => (window as unknown as { simulator: Sim }).simulator.autumn.halloweenHouses().find((h) => h.neighborhood === 'kayPark' && !h.selfServe && !h.smashed)!);
  const len = Math.hypot(house.yard.x - house.door.x, house.yard.z - house.door.z) || 1;
  const spot = { x: house.door.x + ((house.yard.x - house.door.x) / len) * 1.2, z: house.door.z + ((house.yard.z - house.door.z) / len) * 1.2 };
  for (const [page, dx] of [[host, 0], [guest, 1]] as const)
    await page.evaluate(([x, z]) => (window as unknown as { simulator: Sim }).simulator.game.place({ x, z, yaw: 0 }), [spot.x + dx, spot.z] as const);

  // The host goes trick-or-treating: dusk falls on the guest's screen too, and the chat says who went where.
  await host.evaluate(() => (window as unknown as { simulator: Sim }).simulator.autumn.startTrickOrTreat('kayPark'));
  await expect.poll(async () => (await clockOf(guest)).hour, { timeout: 30_000 }).toBeGreaterThan(18.5);
  expect((await clockOf(host)).hour).toBeGreaterThan(18.5);
  // The lobby panel isn't redrawn while you play, and the game's chat feed fades: read the lines the guest got.
  const chatOf = (page: Page) => page.evaluate(() => (window as unknown as { simulator: { lobby: { client: { chat: { text: string }[] } } } }).simulator.lobby.client.chat.map((l) => l.text));
  await expect.poll(() => chatOf(guest), { timeout: 30_000 }).toContain(`${hostName} went trick-or-treating in Tam Valley. Dusk falls on the town.`);

  // And the guest can go trick-or-treating at the same doors.
  await expect.poll(() => guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.extraAction?.()?.label ?? null), { timeout: 30_000 }).not.toBeNull();
});

// Racing the Dipsea together (specs/60-dipsea.md#together).
test('the Dipsea together: one calls it, the other picks a runner, both line up and run the same race, and it ends when the last one’s out', async ({ browser, browserName }) => {
  test.slow(browserName === 'chromium', 'Two pages drawn in software at once');
  type Sim = {
    clock: { hour: number; season: string };
    game: import('../../src/gameplay/simulation').Simulation;
    dipsea: ReturnType<typeof import('../../src/engine/game-dipsea').installDipsea>;
    remotes: { figure(id: string): unknown };
    lobby: { client: { id: string; sky: { pace?: number } | null; chat: { text: string }[] } };
  };
  type Shared = import('../../src/gameplay/dipsea-together').SharedRace;
  const hal = await joinAs(browser, 'Hal', 'touch');
  const ivy = await joinAs(browser, 'Ivy', 'touch');
  const hostPage = async () => {
    for (const page of [hal, ivy])
      if ((await page.getByRole('button', { name: 'Start' }).isVisible()) || (await page.getByRole('button', { name: 'End game' }).isVisible())) return page;
    return null;
  };
  await expect.poll(hostPage, { timeout: 120_000 }).not.toBeNull();
  const host = (await hostPage())!;
  const guest = host === hal ? ivy : hal;
  const [hostName, guestName] = host === hal ? ['Hal', 'Ivy'] : ['Ivy', 'Hal'];
  if (await host.getByRole('button', { name: 'End game' }).isVisible()) await host.getByRole('button', { name: 'End game' }).click();
  await expect(host.getByRole('combobox', { name: 'Game type' })).toBeEnabled();
  await host.getByRole('combobox', { name: 'Game type' }).selectOption('coop');
  for (const page of [hal, ivy]) await page.getByRole('button', { name: 'Ready' }).click();
  await host.getByRole('button', { name: 'Start' }).click();
  for (const page of [hal, ivy]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Enter game' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  }
  // A summer morning, from the host.
  await host.evaluate(() => {
    const radio = document.querySelector('input[name="season"][value="summer"][form="settings"]') as HTMLInputElement;
    radio.checked = true;
    radio.dispatchEvent(new Event('input'));
    const time = document.querySelector('select[name="time"][form="settings"]') as HTMLSelectElement;
    time.value = 'morning';
    time.dispatchEvent(new Event('input'));
  });
  for (const page of [hal, ivy])
    await expect.poll(() => page.evaluate(() => { const c = (window as unknown as { simulator: Sim }).simulator.clock; return `${c.season} ${Math.round(c.hour)}`; })).toBe('summer 8');
  /** In front of June, talking to her. */
  const ask = async (page: Page) => {
    await page.bringToFront();
    await page.evaluate(() => {
      const { game, dipsea } = (window as unknown as { simulator: Sim }).simulator;
      game.place(dipsea.day.beside()!);
      dipsea.day.action(game)!.run();
    });
    await expect(page.locator('#dipsea-board')).toBeVisible();
  };
  const race = (page: Page) =>
    page.evaluate(() => {
      const { dipsea, lobby } = (window as unknown as { simulator: Sim }).simulator;
      const r = dipsea.day.race as Shared | null;
      return r && { phase: dipsea.day.phase, stage: r.stage, joined: r.joined, seed: r.seed, friends: r.friends.map((f) => f.name), pace: lobby.client.sky?.pace ?? 1, names: r.field.slice(0, 5).map((f) => f.name) };
    });

  // Both at June's board. The host picks, which calls it; the guest's board says who's running, still open.
  await ask(guest);
  await ask(host);
  await host.locator('[data-runner="winnie"]').click();
  await expect(host.locator('#dipsea-board')).toBeHidden();
  await expect.poll(async () => (await race(host))?.phase).toBe('countdown');
  await expect(host.locator('#dipsea .state')).toContainText(/You go in \d+ s/);
  await guest.bringToFront();
  await expect(guest.locator('#dipsea-board > p').first()).toContainText(`${hostName} called it!`);
  await expect(guest.locator('[data-runner="winnie"] .dipsea-taken')).toHaveText(`Running: ${hostName}`);
  // The same runner, so they go together.
  await guest.locator('[data-runner="winnie"]').click();
  await expect.poll(async () => (await race(guest))?.joined).toBe(true);

  // With everyone in, they're off within seconds: one race, the same people on both screens, the morning held.
  for (const page of [host, guest]) {
    await page.bringToFront();
    await expect.poll(async () => (await race(page))?.phase, { timeout: 60_000 }).toBe('run');
  }
  const [a, b] = [(await race(host))!, (await race(guest))!];
  expect(a.seed).toBe(b.seed);
  expect(a.names).toEqual(b.names);
  expect(a.friends).toEqual([guestName]);
  expect(b.friends).toEqual([hostName]);
  expect(a.pace).toBeLessThan(0.1);
  await expect(guest.locator('#dipsea .of')).toHaveText('of 152');
  const chat = await guest.evaluate(() => (window as unknown as { simulator: Sim }).simulator.lobby.client.chat.map((l) => l.text));
  expect(chat.join('\n')).toContain(`${hostName} called the Dipsea as Winnie`);
  // The host is drawn as Winnie on the guest's screen.
  const hostId = await host.evaluate(() => (window as unknown as { simulator: Sim }).simulator.lobby.client.id);
  expect(await guest.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.dipsea.link.kitOf(id)?.runner, hostId)).toBe('winnie');
  // (The figure whose hands the trophy goes in, if they win.)
  await expect.poll(() => guest.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.remotes.figure(id) !== null, hostId)).toBe(true);

  // The guest's out of it. (The race goes on for the host.)
  await guest.evaluate(() => {
    const { game, dipsea } = (window as unknown as { simulator: Sim }).simulator;
    dipsea.day.quit(game);
  });
  await expect(guest.locator('#dipsea')).toBeHidden();
  await host.bringToFront();
  await expect.poll(async () => (await race(host))?.friends).toEqual([]);
  expect((await race(host))!.phase).toBe('run');
  // The last one out ends it, on both screens, and the day goes on as it was.
  await host.evaluate(() => {
    const { game, dipsea } = (window as unknown as { simulator: Sim }).simulator;
    dipsea.day.quit(game);
  });
  for (const page of [host, guest]) {
    await page.bringToFront();
    await expect.poll(() => race(page)).toBeNull();
  }
  await expect.poll(() => host.evaluate(() => (window as unknown as { simulator: Sim }).simulator.lobby.client.sky?.pace ?? 1)).toBe(1);
});

test('two pilots can fly separate Richardson Bay Iskras and reset independently', async ({ browser }) => {
  type Sim = { game: import('../../src/gameplay/simulation').Simulation };
  const first = await joinAs(browser, 'Nina', 'touch', false);
  const second = await joinAs(browser, 'Teo', 'touch', false);
  const height = (page: Page) => page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return game.entry(game.mode)?.physics.body.position.y ?? 0;
  });
  for (const [page, id] of [[first, 'jet'], [second, 'jet-2']] as const) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await skipDrawing(page);
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { simulator: Sim }).simulator.game.shared)).toBe(true);
    await standBy(page, id, -1);
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await game(page)).mode).toBe(id);
  }
  for (const [page, other] of [[second, 'jet'], [first, 'jet-2']] as const) {
    await page.bringToFront();
    await expect.poll(() => page.evaluate(id => (window as unknown as { simulator: Sim }).simulator.game.isElsewhere(id), other)).toBe(true);
    // The other's Iskra, parked close by, is heard as a jet, not a Cessna (specs/10-sound.md#other-aircraft).
    if (page === second)
      await expect
        .poll(() => page.evaluate(() => { const a = (window as unknown as { simulator: { audio: { last: { aircraft: { loop: string; loopGain: number } } | null } } }).simulator.audio.last?.aircraft; return a && a.loopGain > 0 ? a.loop : null; }))
        .toBe('jet');
    // Start at cruise to exercise shared flight without repeating the takeoff tests.
    await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const { x, z } = game.entry(game.mode)!.physics.body.position;
      game.startFlight(game.mode, { x, z, yaw: 0, y: 600, speed: 120 });
    });
    await expect.poll(() => height(page)).toBeGreaterThan(500);
  }
  await first.keyboard.press('Backspace');
  await expect.poll(() => height(first)).toBeLessThan(10);
  expect((await game(first)).mode).toBe('jet');
  await second.bringToFront();
  expect((await game(second)).mode).toBe('jet-2');
  expect(await height(second)).toBeGreaterThan(500);
});

test('the 18-wheeler turns and changes hands without leaving its trailer behind', async ({ browser }) => {
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    remotes: import('../../src/engine/remote-players').RemotePlayers;
    lobby: { client: { id: string } };
  };
  const driver = await joinAs(browser, 'Lou', 'touch', false);
  const spectator = await joinAs(browser, 'Cal', 'touch', false);
  for (const page of [driver, spectator]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await skipDrawing(page);
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { simulator: Sim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  }
  // Watch from outside the sweep of the rig. A spectator at the passenger
  // door of the cab gets knocked over as the driver turns right.
  await spectator.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.entryPoint('transporter', -1);
    const right = game.entry('transporter')!.physics.body.right;
    game.travel({ x: p.x - 9 * right.x, z: p.z - 9 * right.z, yaw: game.walker.yaw });
  });
  await driver.bringToFront();
  await standBy(driver, 'transporter', -1);
  const id = await driver.evaluate(() => (window as unknown as { simulator: Sim }).simulator.lobby.client.id);
  await driver.keyboard.press('KeyE');
  await expect.poll(async () => (await game(driver)).mode).toBe('transporter');
  const localAngle = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.car?.trailer?.angle ?? 0);
  await driver.keyboard.down('KeyW');
  await driver.keyboard.down('KeyD');
  await expect.poll(async () => Math.abs(await localAngle(driver))).toBeGreaterThan(0.2);
  await driver.keyboard.up('KeyW');
  await driver.keyboard.up('KeyD');
  await driver.keyboard.down('Space');
  await expect.poll(() => driver.evaluate(() => Math.abs((window as unknown as { simulator: Sim }).simulator.game.car!.speed))).toBeLessThan(0.1);
  await driver.keyboard.up('Space');
  const angle = await localAngle(driver);
  expect(Math.abs(angle)).toBeGreaterThan(0.05);
  await spectator.bringToFront();
  await expect.poll(() => spectator.evaluate(id => {
    const remote = (window as unknown as { simulator: Sim }).simulator.remotes.poseOf(id);
    return remote?.k === 'ride' ? remote.trailer?.[0] : undefined;
  }, id)).toBeCloseTo(angle, 1);
  await driver.bringToFront();
  await driver.keyboard.press('KeyE');
  await expect.poll(async () => (await game(driver)).mode).toBe('foot');
  await spectator.bringToFront();
  await expect.poll(() => spectator.evaluate(() => !(window as unknown as { simulator: Sim }).simulator.game.isElsewhere('transporter'))).toBe(true);
  await standBy(spectator, 'transporter', -1);
  await expect.poll(async () => (await game(spectator)).nearby).toBe('transporter');
  await spectator.keyboard.press('KeyE');
  await expect.poll(async () => (await game(spectator)).mode).toBe('transporter');
  expect(await localAngle(spectator)).toBeCloseTo(angle, 1);
});

test('two Formula drivers share duplicate paint, a countdown and six Club rivals', async ({ browser }) => {
  const a = await joinAs(browser, 'Adrian', 'touch', false);
  const b = await joinAs(browser, 'Sam', 'touch', false);
  type RaceWindow = { simulator: { formula: { grid(): import('../../src/gameplay/formula').Grid | undefined } } };
  const field = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as RaceWindow).simulator.formula.grid();
      return g && [g.start, ...g.drivers.map((d) => d.number)];
    });
  for (const page of [a, b]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('tab', { name: 'Activities' }).click();
    await page.getByRole('button', { name: 'Garage: Formula racing' }).click();
    await expect(page.locator('#formula-garage [data-drive="lan"]')).toBeEnabled({ timeout: 60000 });
    // Traveling to the garage re-enables rendering. Keep the two WebGL
    // worlds idle while driving the HTML menus, as we do on the grid.
    await skipDrawing(page);
  }
  await b.locator('#formula-garage [data-gear]').click();
  await b.locator('[data-piece=raceHelmet][value="5"]').click();
  await b.locator('#gear-picker [data-apply]').click();
  // Both garages are open. Sam sees Adrian's new grid without reopening it.
  for (const page of [a, b]) {
    await page.bringToFront();
    const button = page.locator('#formula-garage [data-drive="lan"]');
    await expect(button).toContainText(page === a ? 'Open a grid' : 'Join grid · 1 ready');
    await button.click();
    await expect(page.locator('#formula-garage')).toBeHidden();
    await skipDrawing(page);
    await expect(page.locator('#formula-timing')).toBeVisible();
  }
  await expect.poll(() => field(a)).toEqual([null, 12, 1]);
  const drivers = (page: Page) => page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    return app.root.find(e => e.name.startsWith('Driver ')).map(e => e.name).sort();
  });
  for (const page of [a,b]) await expect.poll(() => drivers(page)).toEqual(['Driver 0/0','Driver 5/0']);
  await b.locator('#formula-timing button').click();
  await expect(b.locator('#gear-picker')).toContainText('Race continues');
  expect(await b.evaluate(() => (window as unknown as { simulator: { game: { paused: boolean } } }).simulator.game.paused)).toBe(false);
  await b.locator('[data-piece=raceSuit][value="2"]').click();
  await b.locator('#gear-picker [data-apply]').click();
  for (const page of [a,b]) await expect.poll(() => drivers(page)).toEqual(['Driver 0/0','Driver 5/2']);
  await a.bringToFront();
  await a.keyboard.press('e');
  await expect.poll(async () => (await field(a))?.length).toBe(9);
  const started = await field(a);
  await expect.poll(() => field(b)).toEqual(started);
  expect(new Set(started!.slice(1)).size).toBe(8);
  await expect(a.locator('#formula-lights')).toBeHidden({ timeout: 30000 });
  await expect(b.locator('#formula-lights')).toBeHidden({ timeout: 30000 });
  // The timing panel replaces the town map. Even requesting an already
  // cached tile would paint into a hidden canvas every HUD update.
  await expect(a.locator('#map')).toBeHidden();
  await a.evaluate(() => {
    const w = window as unknown as { simulator: { mapPictures: import('../../src/engine/map-tiles').MapPictures }; mapDraws: number };
    const pictures = w.simulator.mapPictures;
    const draw = pictures.drawView.bind(pictures);
    w.mapDraws = 0;
    pictures.drawView = (...args) => {
      w.mapDraws++;
      draw(...args);
    };
  });
  const mapDraws = () => a.evaluate(() => (window as unknown as { mapDraws: number }).mapDraws);
  await a.keyboard.down('w');
  await expect.poll(() => b.evaluate(() => (window as unknown as RaceWindow).simulator.formula.grid()?.drivers[0].lap), { timeout: 30000 }).toBe(1);
  await a.keyboard.up('w');
  type RaceGame = { simulator: { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley } };
  // Drive through the first gate in the left runoff. The second client
  // should see the host advance the gate while excluding the best time.
  await a.evaluate(async () => {
    const { game, world } = (window as unknown as RaceGame).simulator;
    const lap = world.lagunitas!.lap, car = game.car!;
    const start = lap.project(car.body.position.x, car.body.position.z)!;
    for (let i = 1; i <= 48; i++) {
      const s = start.s + (738 - start.s) * i / 48;
      const p = lap.at(s, start.d + (-12 - start.d) * Math.min(1, i / 12));
      car.place(world, p.x, p.z, p.yaw, p.y + 1.5);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  });
  await expect.poll(() => b.evaluate(() => {
    const d = (window as unknown as RaceWindow).simulator.formula.grid()!.drivers[0];
    return [d.gate, d.missed, d.clean];
  })).toEqual([1, false, false]);
  // Rejoin the running race before testing contact. Confirm the other
  // driver actually saw the seat go away and return on the same grid.
  type RaceClient = { simulator: { lobby: { client: import('../../src/net/client').LobbyClient } } };
  const seat = await a.evaluate(() => {
    const { client } = (window as unknown as RaceClient).simulator.lobby;
    client.close();
    return client.id!;
  });
  const away = () => b.evaluate(id =>
    (window as unknown as RaceClient).simulator.lobby.client.view?.players.find(p => p.id === id)?.away, seat);
  await expect.poll(away).toBe(true);
  await a.evaluate(() => (window as unknown as RaceClient).simulator.lobby.client.connect());
  await expect.poll(away).toBe(false);
  await expect.poll(() => a.evaluate(() => {
    const { lobby, game, formula } = (window as unknown as RaceClient & RaceGame & RaceWindow).simulator;
    const driver = formula.grid()?.drivers[0];
    return [lobby.client.status, driver?.id, driver?.gate, game.car?.wheels.every(w => w.rotation && Number.isFinite(w.rate))];
  })).toEqual(['open', seat, 1, true]);
  expect(await field(a)).toEqual(started);
  // Station both cars beyond the starting pack. Only the rear car takes throttle.
  for (const [page, s] of [[b, 915], [a, 900]] as const) {
    await page.evaluate((station) => {
      const { game, world } = (window as unknown as RaceGame).simulator;
      const p = world.lagunitas!.lap.at(station, 6);
      game.car!.place(world, p.x, p.z, p.yaw, p.y + 1.5);
    }, s);
  }
  await expect.poll(() => a.evaluate(() => {
    const { formula, world } = (window as unknown as RaceWindow & RaceGame).simulator;
    return formula.grid()?.drivers.slice(0, 2).every((d, i) =>
      !d.protected && Math.abs(world.lagunitas!.lap.project(d.x, d.z)!.s - (900 + i * 15)) < 1);
  })).toBe(true);
  await a.keyboard.down('w');
  await expect.poll(() => b.evaluate(() => {
    const { game, world } = (window as unknown as RaceGame).simulator;
    const { x, z } = game.car!.body.position;
    return world.lagunitas!.lap.project(x, z)?.s;
  })).toBeGreaterThan(915.5);
  await a.keyboard.up('w');
  expect(await mapDraws()).toBe(0);
  for (const page of [a, b]) {
    await page.keyboard.press('x');
    await page.keyboard.press('x');
    await expect(page.locator('#formula-timing')).toBeHidden();
  }
  await expect.poll(mapDraws).toBeGreaterThan(0);
});

test('seasonal activities let only the host switch the shared season', async ({ browser }) => {
  const host = await joinAs(browser, 'Sky', 'touch', false);
  const guest = await joinAs(browser, 'Bay', 'touch', false);
  for (const page of [guest, host]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('tab', { name: 'Activities' }).click();
  }
  const skiing = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Skiing on Mt. Tam' });
  const before = await where(guest);
  await expect(skiing(guest)).toContainText('Host must switch to Winter');
  await expect(skiing(guest).getByRole('button')).toBeHidden();
  const prompts: string[] = [];
  host.on('dialog', async dialog => {
    prompts.push(dialog.message());
    if (prompts.length === 1) await dialog.dismiss();
    else await dialog.accept();
  });
  const go = skiing(host).getByRole('button', { name: 'Go in Winter' });
  await go.click();
  await expect(go).toBeVisible();
  await expect(skiing(guest)).toContainText('Host must switch to Winter');
  await go.click();
  await expect(host.locator('#hud')).toBeVisible();
  expect(prompts).toEqual(Array(2).fill('Switch to Winter for everyone and go?'));
  await guest.bringToFront();
  await expect(skiing(guest).getByRole('button', { name: 'Go: Skiing' })).toBeVisible();
  const after = await where(guest);
  expect([after.x, after.z]).toEqual([before.x, before.z]);
  expect(Math.abs((await where(host)).x - after.x)).toBeGreaterThan(100);
});

test('a dinosaur in town is visible to a friend and one roar drops the same lunch for both', async ({ browser }) => {
  type DinoWindow = Window & {
    simulator: {
      game: import('../../src/gameplay/simulation').Simulation;
      app: import('playcanvas').AppBase;
      traffic: import('../../src/gameplay/traffic').Traffic;
    };
  };
  const rex = await joinAs(browser, 'Chomp', 'touch', false);
  const friend = await joinAs(browser, 'Lunch', 'touch', false);
  for (const page of [friend, rex]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    if (page === rex) {
      await page.getByRole('tab', { name: 'You' }).click();
      await page.locator('[data-mode=dino]').click();
      await page.locator('[data-dino=rex]').click();
    }
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
  await expect.poll(() => friend.evaluate(() => !!(window as unknown as DinoWindow).simulator.app.root.findByName('Player dinosaur'))).toBe(true);
  await expect.poll(() => rex.evaluate(() => (window as unknown as DinoWindow).simulator.traffic.people.length)).toBeGreaterThan(0);
  await rex.evaluate(() => {
    const { game, traffic } = (window as unknown as DinoWindow).simulator;
    const w = game.walker;
    const d = (p: { x: number; z: number }) => Math.hypot(p.x - w.x, p.z - w.z);
    const person = [...traffic.people].sort((a, b) => d(a) - d(b))[0];
    game.place({ x: person.x + 4, z: person.z, yaw: 0 });
  });
  await rex.locator('#touch').getByText('Roar', { exact: true }).click();
  const food = (page: Page) => page.evaluate(() => (window as unknown as DinoWindow).simulator.game.dinoTown.food.map((f) => f.id));
  await expect.poll(() => food(rex)).not.toHaveLength(0);
  await expect.poll(() => food(friend)).toEqual(await food(rex));
});

test("a friend sees a dented car travel through Shineology and leave repaired", async ({ browser }) => {
  type WashSim = {
    game: import('../../src/gameplay/simulation').Simulation;
    remotes: import('../../src/engine/remote-players').RemotePlayers;
  };
  const driver = await joinAs(browser, 'Cam', 'touch', false);
  const friend = await joinAs(browser, 'Ali', 'touch', false);
  for (const page of [friend, driver]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    // The shared town remembers the fleet RS6's fire from the damage test.
    if (page === driver) await page.getByLabel('Your car').selectOption('rs6');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { simulator: WashSim }).simulator.game.shared), { timeout: 60_000 }).toBe(true);
  }
  await friend.evaluate(() => {
    const { game } = (window as unknown as { simulator: WashSim }).simulator;
    const s = game.wash.sites[0];
    game.travel({ x: s.x, z: s.z - 7, yaw: Math.PI });
  });
  const mine = await driver.evaluate(() => {
    const { game } = (window as unknown as { simulator: WashSim }).simulator;
    const s = game.wash.sites[0];
    const car = game.entry(game.layout.yours)!;
    car.physics.place(game.world, s.x + 10*Math.sin(s.yaw), s.z + 10*Math.cos(s.yaw), s.yaw);
    car.condition = 25;
    car.dents.push({ point: [0.6, 0.6, -1.4], normal: [-1, 0, 0], depth: 0.08 });
    Object.assign(game.walker, game.entryPoint(car.id, -1));
    return car.id;
  });
  await expect.poll(async () => (await game(driver)).nearby).toBe(mine);
  await driver.getByRole('button', { name: 'Use', exact: true }).click();
  await expect.poll(async () => (await game(driver)).mode).toBe(mine);
  const observed = () => friend.evaluate(() => {
    const { game, remotes } = (window as unknown as { simulator: WashSim }).simulator;
    const s = game.wash.sites[0], p = remotes.markers().find(m => m.name === 'Cam');
    if (!p) return null;
    const d = (s.x - p.x)*Math.sin(s.yaw) + (s.z - p.z)*Math.cos(s.yaw);
    return { along: d, damage: remotes.damage()[0] };
  });
  await expect.poll(async () => {
    const car = await observed();
    return car && Math.abs(car.along) < 6 && car.damage?.dents === 1;
  }, { intervals: [150], timeout: 60_000 }).toBe(true);
  await expect.poll(async () => {
    const car = await observed();
    return car && car.along > 9 && car.damage?.dents === 0 && !car.damage.smoke;
  }, { timeout: 60_000 }).toBe(true);
});

test('a stale touch page gets one reload warning and rejoins on the served build', async ({ browser }) => {
  const page = await (await newContext(browser)).newPage();
  // Simulate a host update on the first connection. Reload reconnects to the real build.
  let first = true;
  await page.routeWebSocket('**/ws', (socket) => {
    const host = socket.connectToServer();
    host.onMessage((message) => {
      if (first && typeof message === 'string') {
        const packet = JSON.parse(message);
        if (packet.t === 'welcome') {
          first = false;
          socket.send(JSON.stringify({ ...packet, build: 'index-updated.js' }));
          return;
        }
      }
      socket.send(message);
    });
  });
  const join = async () => {
    await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 90_000 });
    await page.getByRole('button', { name: 'Join game' }).click();
    await expect(page.locator('#lobby')).toBeVisible();
    await skipDrawing(page);
    await expect(players(page)).toHaveCount(1);
  };
  await page.goto(base + '/?quality=low&input=touch');
  await join();
  const warning = page.locator('#stale-build');
  await expect(warning).toBeVisible();
  await Promise.all([page.waitForEvent('domcontentloaded'), warning.getByRole('button').click()]);
  await join();
  await expect(warning).toBeHidden();
});

test('a friend sees the same companion at the pet shop and on patrol', async ({ browser }) => {
  type PetWindow = {
    simulator: {
      game: import('../../src/gameplay/simulation').Simulation;
      app: import('playcanvas').AppBase;
      monsters: import('../../src/gameplay/monsters').Monsters;
    };
  };
  const owner = await joinAs(browser, 'Pip', 'touch', false);
  const friend = await joinAs(browser, 'Kit', 'touch', false);
  for (const page of [friend, owner]) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(() => page.evaluate(() => !!(window as unknown as PetWindow).simulator.game.shared), { timeout: 60000 }).toBe(true);
  }
  const visit = async (pet: string) => {
    await owner.evaluate(() => {
      const { game } = (window as unknown as PetWindow).simulator;
      game.travel(game.spots.find((s) => s.kind === 'pet')!);
    });
    await owner.getByRole('button', { name: 'Use', exact: true }).click();
    await owner.getByRole('button', { name: 'Adopt ' + pet, exact: true }).click();
    for (const page of [owner, friend]) {
      await expect
        .poll(() =>
          page.evaluate((name) => {
            const { game, app } = (window as unknown as PetWindow).simulator;
            return game.sharedPets.some((f) => f.kind === name) && !!app.root.findByName('Pet ' + name);
          }, pet.toLowerCase()),
        )
        .toBe(true);
    }
  };
  for (const pet of ['Dog', 'Parrot']) {
    await visit(pet);
    // Move together to the hills. The host spawns the monsters outside downtown.
    for (const page of [friend, owner])
      await page.evaluate(() => {
        const { game } = (window as unknown as PetWindow).simulator;
        game.place({ x: -850, z: -800, yaw: 0 });
      });
    const target = await owner.waitForFunction(
      () => {
        const { game, monsters } = (window as unknown as PetWindow).simulator;
        const m = monsters.monsters.find(
          (m) => !m.tag && m.state === 'wander' && ['zombie', 'brute', 'slime'].includes(m.kind) && !game.world.solid(m.x, m.z, 1.6, m.y + 0.1, m.y + 1.8),
        );
        return m && { x: m.x, z: m.z, yaw: 0 };
      },
      undefined,
      { timeout: 60000 },
    );
    const point = await target.jsonValue();
    const witnesses = [friend, owner].map((page) =>
      page.waitForFunction(
        (kind) => (window as unknown as PetWindow).simulator.game.sharedPets.some((f) => f.kind === kind && f.action > 0),
        pet.toLowerCase(),
        { timeout: 30000 },
      ),
    );
    await friend.evaluate((p) => (window as unknown as PetWindow).simulator.game.place({ ...p, x: p.x + 12 }), point!);
    await owner.evaluate((p) => (window as unknown as PetWindow).simulator.game.place(p), point!);
    await Promise.all(witnesses);
    // Both devices need to be near the store to see the next adoption.
    for (const page of [friend, owner])
      await page.evaluate(() => {
        const { game } = (window as unknown as PetWindow).simulator;
        game.place(game.layout.start);
      });
  }
});
