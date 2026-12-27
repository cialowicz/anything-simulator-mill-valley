import { expect, type Locator, type Page } from '@playwright/test';

/** Pages whose game steps without being drawn (`skipDrawing`). */
const undrawn = new WeakSet<Page>();

type Drawn = { simulator?: { app: { autoRender: boolean } } };
const setDrawing = (page: Page, on: boolean) =>
  page.evaluate((on) => {
    const app = (window as unknown as Drawn).simulator?.app;
    if (app) app.autoRender = on;
  }, on);

/**
 * From here on, `advanceTime` steps the game without drawing it. On CI's software renderer,
 * drawing is almost all of a step's cost (8 s of play: 33–35 s drawn, 1.4 s not), and the game
 * itself runs the same: all of it is in the update step. Not for tests that look at what's drawn
 * (pixels, flicker, draw calls, photos). See specs/00-project-scaffold.md#browser-test-tools.
 * `E2E_DRAW=1` draws anyway, to tell whether a failure has to do with not drawing.
 */
export async function skipDrawing(page: Page) {
  if (process.env.E2E_DRAW) return;
  undrawn.add(page);
  await setDrawing(page, false);
}

/**
 * Draws the game as it is now, once, without stepping it: before a screenshot of a test that
 * skips drawing, or to compile the shaders of what's in view.
 */
export async function drawNow(page: Page) {
  await page.evaluate(() => (window as unknown as { simulator: { app: { render(): void } } }).simulator.app.render());
}

/** Draws again as the game steps, after `skipDrawing`. */
export async function keepDrawing(page: Page) {
  undrawn.delete(page);
  await setDrawing(page, true);
}

// Advance several physics ticks per rendered frame on software-rendered CI browsers.
// Keep each interval below PlayCanvas's 100 ms maximum frame delta.
export async function advanceTime(page: Page, milliseconds: number) {
  // Off again each time: a trip's town building turns drawing back on when it's done.
  if (undrawn.has(page)) await setDrawing(page, false);
  while (milliseconds >= 80) {
    await page.clock.fastForward(80);
    milliseconds -= 80;
  }
  if (milliseconds) await page.clock.runFor(milliseconds);
}

/**
 * Steps the game until `check`, run in the page with `arg`, is true, looking every `every` ms of
 * game time; fails once `seconds` of game time have passed. Game time, not time on the clock,
 * so a slow or busy machine waits just as long in the game. Returns the game seconds it took.
 */
export async function until<A = undefined>(page: Page, check: (arg: A) => boolean, seconds: number, arg?: A, every = 400) {
  for (let waited = 0; ; waited += every) {
    if (await page.evaluate(check as (arg: unknown) => boolean, arg)) return waited / 1000;
    if (waited >= seconds * 1000) throw new Error(`not so after ${seconds} s of game time: ${check.toString().slice(0, 200)}`);
    await advanceTime(page, every);
  }
}

/**
 * Puts you on foot at a spot, as fast travel does (the town is built around you as you play on),
 * facing `yaw`. Fails if the game won't take you: in a match, in jail or with the police after you.
 */
export async function place(page: Page, to: { x: number; z: number; yaw?: number }) {
  const went = await page.evaluate((to) => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    return game.travel({ x: to.x, z: to.z, yaw: to.yaw ?? game.walker.yaw });
  }, to);
  expect(went, `fast travel to ${to.x}, ${to.z}`).toBeTruthy();
}

export async function driveFor(page: Page, keys: string[], milliseconds: number) {
  for (const key of keys) await page.keyboard.down(key);
  await advanceTime(page, milliseconds);
  for (const key of keys) await page.keyboard.up(key);
}

export async function captureMouse(page: Page, button: string) {
  await page.bringToFront();
  // After a jump the button's held while the town is built there, 10 s and more on High on a slow
  // CI runner, and then the game goes on by itself.
  await expect(page.locator('#play')).toBeEnabled({ timeout: loadTimeout });
  await expect(async () => {
    // A panel's own button (like the garage's Done) may already have captured the mouse,
    // with the menu still showing until pointerlockchange arrives. Bound the click so a
    // menu that hides mid-click gets retried instead of waiting on the button forever.
    if (await page.locator('#menu').isVisible()) {
      const target = page.getByRole('button', { name: button, exact: true });
      await settleCursor(page, target);
      await target.click({ timeout: 1000 });
    }
    await expect(page.locator('#hud')).toBeVisible({ timeout: 600 });
  }).toPass({ timeout: 10000 });
}

/**
 * Moves the cursor onto a menu button and waits until the page has seen the move.
 * Chromium delivers mouse moves with the next frame, and under the paused test clock that
 * can come after the click has captured the mouse. The cursor's trip to the button would
 * then turn the view, so make the trip while the menu is still up and the game paused.
 */
async function settleCursor(page: Page, target: Locator) {
  const moved = page
    .evaluate(() => new Promise<void>((resolve) => window.addEventListener('mousemove', () => resolve(), { once: true, capture: true })))
    .catch(() => {});
  await target.hover({ timeout: 1000 });
  await Promise.race([moved, new Promise((resolve) => setTimeout(resolve, 1000))]);
}

/** Reads the simulation through the page's debug hook. Inputs still go through the keyboard. */
export async function state(page: Page) {
  return page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const a = game.active;
    return { mode: game.mode, x: a.x, y: a.y, z: a.z, yaw: a.yaw, speed: a.speed, paused: game.paused };
  });
}

/** Moves the mouse aim or camera by a relative amount, as pointer lock reports it. */
export async function look(page: Page, dx: number, dy: number) {
  await page.evaluate(([x, y]) => window.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })), [dx, dy]);
}

/**
 * How long the world may take to load before Play is enabled. Software-rendered CI browsers
 * take several seconds to build the map, more than Playwright's 5 s default. On High (the
 * default on a computer) Firefox builds the town about twice as slowly as on Low: 25 s on a
 * busy laptop, 30 s and more on CI, where the settings test timed out loading.
 */
export const loadTimeout = 60_000;

/** Waits until the world has loaded and the menu's Play button can be pressed. */
export async function waitForPlay(page: Page) {
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({ timeout: loadTimeout });
}

/**
 * Opens the game and presses Play; `beforePlay` runs in the start menu once the world has loaded.
 * The browser has played before, so the menu opens on Locations, unless `firstVisit`
 * (specs/41-menus.md#the-first-visit): then it opens on Stories, and asks for a graphics level.
 */
export async function startPlaying(page: Page, browserName: string, query = '?quality=low', beforePlay?: () => Promise<void>, { firstVisit = false } = {}) {
  await page.setViewportSize({ width: 800, height: 480 });
  if (!firstVisit)
    await page.addInitScript(() => {
      if (localStorage.getItem('anything-simulator:welcomed') === null) localStorage.setItem('anything-simulator:welcomed', '1');
    });
  // Headless Chromium on macOS has no native window to own a captured pointer.
  // The OS cursor boundary is emulated here. Firefox and Linux CI use native capture.
  if (browserName === 'chromium' && process.platform === 'darwin') {
    await page.addInitScript(() => {
      let captured: Element | null = null;
      Object.defineProperty(document, 'pointerLockElement', { get: () => captured });
      Element.prototype.requestPointerLock = async function () {
        captured = this;
        document.dispatchEvent(new Event('pointerlockchange'));
      };
      document.exitPointerLock = () => {
        captured = null;
        document.dispatchEvent(new Event('pointerlockchange'));
      };
    });
  }
  await page.clock.install({ time: new Date('2026-11-23T12:00:00Z') });
  await page.goto('/' + query);
  await waitForPlay(page);
  await page.clock.pauseAt(new Date('2026-11-23T12:01:00Z'));
  await beforePlay?.();
  await captureMouse(page, 'Play');
}

/** Opens Settings with its button at the end of the menu's tabs (specs/41-menus.md#tabs), unless it's open; the menu must be showing. */
export async function openSettings(page: Page, tap = false) {
  const button = page.getByRole('button', { name: 'Settings', exact: true });
  if ((await button.getAttribute('aria-expanded')) === 'true') return;
  await (tap ? button.tap() : button.click());
}

/** Picks a graphics level with the toggle beside Play or Resume (specs/09-settings.md#picking-a-level-first). */
export async function pickGraphics(page: Page, level: 'Low' | 'Medium' | 'High' | 'Ultra') {
  await page.getByRole('radiogroup', { name: 'Graphics' }).getByText(level, { exact: true }).click();
}

/** Opens the menu's You tab: your character, Human or Superhero, and your car (specs/41-menus.md). */
export async function openYou(page: Page, tap = false) {
  const tab = page.getByRole('tab', { name: 'You' });
  await (tap ? tab.tap() : tab.click());
}

/** Jumps to a place from the pause menu's Locations tab (specs/41-menus.md#the-pause-menu). */
export async function jumpTo(page: Page, place: string) {
  await page.getByRole('tab', { name: 'Locations' }).click();
  // Exactly: one place's name can be part of another's, as 'Bolinas' is of 'Bolinas Mesa Air Base'.
  await page.getByRole('button', { name: place, exact: true }).click();
}

/** The shared truck has an Activities shortcut on the airfield. */
export async function visitTransporter(page: Page, touch = false) {
  const activities = page.getByRole('tab', { name: 'Activities' });
  const go = page.getByRole('button', { name: 'Go: Drive the 18-wheeler' });
  if (touch) {
    await page.getByRole('button', { name: 'Pause' }).tap();
    await activities.tap();
    await go.tap();
  } else {
    await page.keyboard.press('Escape');
    await activities.click();
    await go.click();
  }
  // Once the town is built there.
  await expect(page.locator('#menu')).toBeHidden({ timeout: loadTimeout });
}

type Staging = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
};

/**
 * Stands you `ahead` m behind one of the nearest townspeople on foot (no bike, no dog unless
 * `dog`), facing their back and `left` m to their left (in line with the over-the-shoulder
 * crosshair). They stand still, going nowhere, and the cars around go elsewhere in town. The
 * first person tried where you can actually stand (not pushed out of a wall, a bench or a
 * tree) is the one: their id.
 */
/** Sends the cars within 40 m of person `id` elsewhere in town, and lets them go (they leave on the next step). */
async function clearCars(page: Page, id: number) {
  await page.evaluate((id) => {
    const { traffic } = (window as unknown as { simulator: Staging }).simulator;
    const p = traffic.people.find((q) => q.id === id)!;
    for (const c of traffic.cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
  }, id);
  await advanceTime(page, 50);
}

export async function standBehind(page: Page, ahead: number, left = 0, dog = false): Promise<number> {
  const ids = await page.evaluate((dog) => {
    const { game, traffic } = (window as unknown as { simulator: Staging }).simulator;
    const w = game.walker;
    return [...traffic.people]
      .filter((q) => !q.cycle && (dog || !q.dog) && !q.bench && q.down <= 0)
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))
      .slice(0, 10)
      .map((q) => q.id);
  }, dog);
  const place = (id: number) =>
    page.evaluate(
      ({ id, ahead, left }) => {
        const { game, traffic } = (window as unknown as { simulator: Staging }).simulator;
        const p = traffic.people.find((q) => q.id === id)!;
        Object.assign(p, { pace: 0.0001, dest: null, crossing: false, baseSide: p.side });
        const yaw = p.yaw;
        const at = { x: p.x + Math.sin(yaw) * ahead - Math.cos(yaw) * left, z: p.z + Math.cos(yaw) * ahead + Math.sin(yaw) * left };
        Object.assign(game.walker, { ...at, y: p.y, yaw, vy: 0, speed: 0, tumble: null, getUp: 1 });
        return at;
      },
      { id, ahead, left },
    );
  for (const id of ids) {
    await clearCars(page, id);
    const at = await place(id);
    await advanceTime(page, 150);
    const moved = await page.evaluate((at) => {
      const w = (window as unknown as { simulator: Staging }).simulator.game.walker;
      return Math.hypot(w.x - at.x, w.z - at.z);
    }, at);
    if (moved < 0.3) {
      await place(id);
      return id;
    }
  }
  throw new Error('Nowhere clear to stand behind anyone nearby');
}

type StagingWorld = Staging & { world: import('../../src/world/map').MillValley };

/**
 * Stands you 10 m down the road from one of the nearest NPC cars (not a motorcycle, whose
 * rider would take a shot, nor a long bus), facing it with the crosshair on its middle. It
 * stops, the other cars around go elsewhere in town, and the first car with 10 m of street
 * ahead where you can actually stand (not pushed out of a wall or a tree) is the one: its id.
 */
export async function standBeforeCar(page: Page): Promise<number> {
  const candidates = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Staging }).simulator;
    const w = game.walker;
    return [...traffic.cars]
      .filter((c) => c.width > 1.2 && c.length < 6 && !c.turn && !c.disabled && c.s + 12 < c.edge.length)
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))
      .slice(0, 10)
      .map((c) => c.id);
  });
  const face = (id: number) =>
    page.evaluate((id) => {
      const { game, traffic, world } = (window as unknown as { simulator: StagingWorld }).simulator;
      const w = game.walker;
      const car = traffic.cars.find((c) => c.id === id)!;
      const p = traffic.pointAt(car.edge, car.forward, car.s + 10, car.lane);
      const y = world.ground(p.x, p.z, car.y + 3).y;
      Object.assign(w, { x: p.x, z: p.z, y, yaw: Math.atan2(-(car.x - p.x), -(car.z - p.z)), vy: 0, speed: 0, tumble: null, getUp: 1 });
      game.lookPitch = Math.atan2(car.y + 0.7 - (y + 1.5), Math.hypot(car.x - p.x, car.z - p.z));
      return { x: p.x, z: p.z };
    }, id);
  for (const id of candidates) {
    // It stops, and the others leave on the next step.
    await page.evaluate((id) => {
      const { traffic } = (window as unknown as { simulator: Staging }).simulator;
      const car = traffic.cars.find((c) => c.id === id)!;
      Object.assign(car, { stunned: 1e9, speed: 0 });
      for (const c of traffic.cars) if (c !== car && Math.hypot(c.x - car.x, c.z - car.z) < 50) c.stranded = true;
    }, id);
    await advanceTime(page, 50);
    const at = await face(id);
    await advanceTime(page, 150);
    const moved = await page.evaluate((at) => {
      const w = (window as unknown as { simulator: Staging }).simulator.game.walker;
      return Math.hypot(w.x - at.x, w.z - at.z);
    }, at);
    if (moved < 0.3) {
      await face(id);
      return id;
    }
  }
  throw new Error('Nowhere clear to stand before any car nearby');
}
