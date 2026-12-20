import { expect, test, type Page } from '@playwright/test';
import { openSettings, openYou, skipDrawing } from './controls';

// Chromium on macOS draws in software (SwiftShader), so a start and a pause can take 30 s.
test.describe.configure({ timeout: 120_000 });

async function waitForPlay(page: Page) {
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 60_000 });
}

const paused = (page: Page) =>
  page.evaluate(() => (window as unknown as { simulator: { game: { paused: boolean } } }).simulator.game.paused);
const locked = (page: Page) => page.evaluate(() => document.pointerLockElement !== null);

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('Play starts without capturing the mouse, and Pause brings back the menu', async ({ page }) => {
    await page.goto('/?quality=low&input=touch');
    await waitForPlay(page);
    await expect(page.locator('#pause')).toBeHidden();
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await paused(page)).toBe(false);
    expect(await locked(page)).toBe(false);

    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#hud')).toBeHidden();
    expect(await paused(page)).toBe(true);
    await page.getByRole('button', { name: 'Resume' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    expect(await paused(page)).toBe(false);
  });

  test('closing the journal goes back to the game without capturing the mouse', async ({ page }) => {
    await page.goto('/?quality=low&input=touch');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await page.keyboard.press('KeyJ');
    await expect(page.locator('#journal')).toBeVisible();
    expect(await paused(page)).toBe(true);
    await page.locator('#journal-close').tap();
    await expect(page.locator('#journal')).toBeHidden();
    await expect(page.locator('#hud')).toBeVisible();
    expect(await paused(page)).toBe(false);
    expect(await locked(page)).toBe(false);
  });
});

test.describe('on a laptop with a touch screen', () => {
  test.use({ hasTouch: true });

  // Jump to and the Activities tab's buttons press Play for you, which forgot the press had
  // been a finger: the touch controls went and the game tried to capture a mouse.
  test('a place tapped in the Travel tab keeps the touch controls', async ({ page }) => {
    // Its main pointer is the trackpad: fine, not coarse.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q.includes('pointer: coarse') ? ({ ...real(q), matches: false } as MediaQueryList) : real(q));
    });
    await page.goto('/?quality=low');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).tap();
    await page.getByRole('tab', { name: 'Locations' }).tap();
    await page.getByRole('button', { name: 'Richardson Bay Airfield' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await locked(page)).toBe(false);
    expect(await paused(page)).toBe(false);
  });
});

type Walker = { x: number; y: number; z: number; yaw: number; vy: number };
const walker = (page: Page) =>
  page.evaluate(() => {
    const w = (window as unknown as { simulator: { game: { walker: Walker } } }).simulator.game.walker;
    return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, vy: w.vy };
  });
const firstPerson = (page: Page) =>
  page.evaluate(() => (window as unknown as { simulator: { game: { firstPerson: boolean } } }).simulator.game.firstPerson);

async function playWithTouch(page: Page, press: 'tap' | 'click' = 'tap', query = '') {
  await page.goto('/?quality=low&input=touch' + query);
  await waitForPlay(page);
  await page.getByRole('button', { name: 'Play' })[press]();
  await expect(page.locator('#hud')).toBeVisible();
}

/** Drags from (x, y) by (dx, dy) in steps, holding at the end for `hold` ms. */
async function drag(page: Page, x: number, y: number, dx: number, dy: number, hold = 0) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}

test.describe('the touch controls', () => {
  test.use({ hasTouch: true });

  test('show while playing with touch, laid out like Minecraft, and hide on pause', async ({ page }) => {
    await playWithTouch(page);
    await expect(page.getByRole('group', { name: 'Movement stick' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Jump' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Weapon' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
    await expect(page.locator('#keys')).toBeHidden();
    // The stick is bottom left, Jump bottom right.
    const view = page.viewportSize()!;
    const stick = (await page.getByRole('group', { name: 'Movement stick' }).boundingBox())!;
    const jump = (await page.getByRole('button', { name: 'Jump' }).boundingBox())!;
    expect(stick.width).toBe(252);
    expect(stick.height).toBe(stick.width);
    expect(stick.x).toBeLessThan(view.width / 4);
    expect(stick.y + stick.height).toBeGreaterThan(view.height * 0.85);
    expect(jump.x).toBeGreaterThan(view.width * 0.75);
    expect(jump.y + jump.height).toBeGreaterThan(view.height * 0.85);

    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.getByRole('group', { name: 'Movement stick' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Jump' })).toBeHidden();
  });

  // Touch players got no help: the Controls tab listed keys and the mouse (finding 8.2).
  test('the first time, a tip says where the controls are, once; the Controls tab shows the touch controls', async ({ page }) => {
    await playWithTouch(page);
    const tip = page.getByRole('dialog', { name: 'Touch controls' });
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('The stick');
    await tip.getByRole('button', { name: 'Got it' }).tap();
    await expect(tip).toBeHidden();
    await page.getByRole('button', { name: 'Pause' }).tap();
    // Controls is under the Settings gear.
    await openSettings(page, true);
    await expect(page.getByRole('region', { name: 'Controls' })).toBeVisible();
    await expect(page.locator('#touch-help')).toBeVisible();
    await expect(page.locator('#touch-help')).toContainText('Drag anywhere else on the screen to look around');
    await expect(page.locator('#panel-controls dl.controls:not(.touch-help)')).toBeHidden();
    // Back in: not shown again.
    await page.getByRole('button', { name: 'Resume' }).tap();
    await expect(page.getByRole('group', { name: 'Movement stick' })).toBeVisible();
    await expect(tip).toBeHidden();
  });

  test('as Brooding Benevolent Billionaire, the buttons name his powers, and a Nightcar button calls his car', async ({ page }) => {
    await page.goto('/?quality=low&input=touch');
    await waitForPlay(page);
    await openYou(page, true);
    await page.locator('#play-as [data-mode="hero"]').tap();
    await page.getByRole('button', { name: /Brooding Benevolent Billionaire/ }).tap();
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await skipDrawing(page);
    // Wingblades are ready: Throw, not Punch; Power, not Weapon; no gun buttons.
    await expect(page.getByRole('button', { name: 'Throw' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Punch' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Weapon' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Aim' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Power' }).tap();
    await expect(page.getByRole('button', { name: 'Grapple' })).toBeVisible();
    // The actions menu lists his powers, not the guns.
    await page.getByRole('button', { name: 'Actions' }).tap();
    await page.getByRole('menuitem', { name: 'Powers' }).tap();
    const actions = page.getByRole('menu', { name: 'Powers' });
    await expect(actions.getByRole('menuitem', { name: 'Wingblades' })).toBeVisible();
    await expect(actions.getByRole('menuitem', { name: 'Pistol' })).toHaveCount(0);
    await actions.getByRole('menuitem', { name: 'Wingblades' }).tap();
    await expect(page.getByRole('button', { name: 'Throw' })).toBeVisible();
    await page.getByRole('button', { name: 'Nightcar' }).tap();
    await expect(page.locator('#prompt')).toContainText('Here comes the Nightcar');
    await expect(page.getByRole('button', { name: 'Webcar' })).toHaveCount(0);
  });

  test('the eye changes the view, Weapons picks a gun, and Options opens the map', async ({ page }) => {
    await playWithTouch(page);
    // Menus and the big map only: drawn in software, the game took 10–20 s to take each tap, and
    // a dozen of them ran out the test's time.
    await skipDrawing(page);
    await page.locator('#touch-tip-ok').tap();
    const view = await firstPerson(page);
    await page.getByRole('button', { name: 'Actions' }).tap();
    const actions = page.getByRole('menu', { name: 'Actions' });
    await expect(actions).toBeVisible();
    await expect(actions.getByRole('menuitem', { name: 'Pistol' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Emotes' })).toBeHidden();
    await page.getByRole('button', { name: 'View', exact: true }).tap();
    await expect(actions).toBeHidden();
    expect(await firstPerson(page)).toBe(!view);

    // Picking a gun brings Fire, Aim and Reload.
    await page.getByRole('button', { name: 'Actions' }).tap();
    await actions.getByRole('menuitem', { name: 'Weapons' }).tap();
    await page.getByRole('menuitem', { name: 'Back' }).tap();
    await actions.getByRole('menuitem', { name: 'Weapons' }).tap();
    await page.getByRole('menuitem', { name: 'Pistol' }).tap();
    await expect(page.getByRole('button', { name: 'Fire' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aim' })).toBeVisible();
    await page.getByRole('button', { name: 'Aim' }).tap();
    await expect(page.getByRole('button', { name: 'Aim' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Menu', exact: true }).tap();
    const options = page.getByRole('menu', { name: 'Options' });
    await expect(options.getByRole('menuitem', { name: 'Chat' })).toHaveCount(0);
    await options.getByRole('menuitem', { name: 'Map' }).tap();
    // The map pauses: the touch controls and the menu are out of sight, and Close plays on.
    await expect(page.locator('#bigmap')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
    await expect(page.locator('#menu')).toBeHidden();
    await page.locator('#bigmap-close').tap();
    await expect(page.locator('#bigmap')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();

    // Tapping the minimap opens the big map too. The touch layer lies over it, so tap its spot.
    const minimap = (await page.locator('#map').boundingBox())!;
    await page.touchscreen.tap(minimap.x + minimap.width / 2, minimap.y + minimap.height / 2);
    await expect(page.locator('#bigmap')).toBeVisible();
    await page.locator('#bigmap-close').tap();
    await expect(page.locator('#bigmap')).toBeHidden();

    // Pause from the options menu.
    await page.getByRole('button', { name: 'Menu', exact: true }).tap();
    await options.getByRole('menuitem', { name: 'Pause' }).tap();
    await expect(page.locator('#menu')).toBeVisible();
    expect(await paused(page)).toBe(true);
  });

  test('two fingers at once: walk with the stick while looking around', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Multi-touch is sent through Chromium devtools');
    await playWithTouch(page);
    await skipDrawing(page);
    const stick = (await page.getByRole('group', { name: 'Movement stick' }).boundingBox())!;
    const cx = stick.x + stick.width / 2,
      cy = stick.y + stick.height / 2;
    const view = page.viewportSize()!;
    const lx = view.width * 0.6,
      ly = view.height * 0.4;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number; id: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id })) });
    const before = await walker(page);
    await touch('touchStart', [{ x: cx, y: cy, id: 1 }]);
    await touch('touchMove', [{ x: cx, y: cy - 45, id: 1 }]);
    await touch('touchStart', [{ x: cx, y: cy - 45, id: 1 }, { x: lx, y: ly, id: 2 }]);
    // An 80 px swipe of the right thumb turns about 46° while the left thumb keeps walking.
    for (let i = 1; i <= 4; i++) await touch('touchMove', [{ x: cx, y: cy - 45, id: 1 }, { x: lx + i * 20, y: ly, id: 2 }]);
    await expect.poll(async () => (await walker(page)).yaw - before.yaw).toBeCloseTo(-0.8);
    await expect.poll(async () => {
      const w = await walker(page);
      return Math.hypot(w.x - before.x, w.z - before.z);
    }, { timeout: 30_000 }).toBeGreaterThan(0.5);
    await touch('touchEnd', []);
  });

  test('people name the buttons, not keys or the mouse', async ({ page }) => {
    // No traffic: a car stopping beside you would take E (its door beats a person). Nothing
    // discovered: City Hall's "Discovered" line would hold the prompt for 3.5 game seconds,
    // which software-drawn CI runs too slowly to see out in the wait below.
    await playWithTouch(page, 'tap', '&traffic=off&discover=off');
    type Sim = {
      game: import('../../src/gameplay/simulation').Simulation;
      activities: import('../../src/gameplay/activities').Activities;
    };
    await page.evaluate(() => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const r = activities.map.ruiz;
      game.travel({ x: r.x + 1.5, z: r.z, yaw: Math.PI / 2 });
    });
    await expect(page.locator('#prompt')).toContainText('Chief Ruiz', { timeout: 20_000 });
    await page.getByRole('button', { name: 'Use', exact: true }).tap();
    await expect(page.locator('#dialogue-speaker')).toHaveText('Chief Ruiz');
    await page.locator('#dialogue-choices button').first().tap();
    await expect(page.locator('#dialogue-text')).toContainText('Lights & siren are in ⋯; hold Fire to spray, and drag to aim.');
  });

  test('Weapon zooms the binoculars round from 12× back to 3×, and the take-off hint names the stick, not W', async ({ page }) => {
    test.setTimeout(240_000);
    type Sim = { game: import('../../src/gameplay/simulation').Simulation };
    await playWithTouch(page, 'tap', '&traffic=off');
    const zoom = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.binoculars);
    await page.getByRole('button', { name: 'Actions' }).tap();
    await page.getByRole('menu', { name: 'Actions' }).getByRole('menuitem', { name: 'Binoculars' }).tap();
    await expect.poll(zoom).toBe(6);
    // The button only steps one way: in to 12×, then round to 3× (specs/18-weapons.md).
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      await page.getByRole('button', { name: 'Weapon' }).tap();
      seen.push(await zoom());
    }
    expect(seen).toContain(12);
    expect(seen[seen.indexOf(12) + 1]).toBe(3);

    await page.getByRole('button', { name: 'Pause' }).tap();
    // Clicked, as in the taxiing test below: the place list's buttons can be slow to settle for a tap.
    await page.getByRole('tab', { name: 'Locations' }).click();
    await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await boardByTouch(page, 'jet');
    // specs/59-flight-controls.md#steps: a touch screen flies Arcade at first, the stick the yoke
    // and the lever the power.
    await expect(page.locator('#objective')).toContainText('Pull the stick back to take off · throttle lever up');
    await expect(page.locator('#objective')).not.toContainText('W throttle');
    await expect(page.getByRole('slider', { name: 'Throttle' })).toBeVisible();
  });
});

// Firefox's touch emulation sends no pointer events for the mouse, so drags and held buttons run without it;
// ?input=touch gives the touch controls, which take any pointer.
test.describe('the touch controls, dragged', () => {
  test('the stick walks, dragging elsewhere looks, and Jump jumps', async ({ page }) => {
    await playWithTouch(page, 'click');
    await skipDrawing(page);
    const stick = (await page.getByRole('group', { name: 'Movement stick' }).boundingBox())!;
    const cx = stick.x + stick.width / 2,
      cy = stick.y + stick.height / 2;
    const before = await walker(page);
    // Forward, held a moment: the hero walks.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 40, { steps: 4 });
    await expect.poll(async () => {
      const w = await walker(page);
      return Math.hypot(w.x - before.x, w.z - before.z);
    }, { timeout: 30_000 }).toBeGreaterThan(0.5);
    await page.mouse.up();

    // A drag on the right of the screen turns the hero.
    const view = page.viewportSize()!;
    const turned = (await walker(page)).yaw;
    await drag(page, view.width * 0.6, view.height * 0.4, 120, 0);
    await expect.poll(async () => Math.abs((await walker(page)).yaw - turned), { timeout: 10_000 }).toBeGreaterThan(0.1);

    // Jump leaves the ground.
    const ground = (await walker(page)).y;
    await page.getByRole('button', { name: 'Jump' }).click();
    await expect.poll(async () => (await walker(page)).y - ground, { timeout: 10_000, intervals: [16] }).toBeGreaterThan(0.1);
  });

  // The Sea Pickle's gun had no button on a touch screen, so Run the Bay could only be won by Kai.
  test('at the Sea Pickle’s helm, Fire fires its gun', async ({ page }) => {
    type Sim = { game: import('../../src/gameplay/simulation').Simulation; story: import('../../src/gameplay/story').Story };
    await playWithTouch(page, 'click', '&traffic=off');
    // Past Dee's Boat, so the Sea Pickle is moored at Schoonmaker Point.
    await page.evaluate(() => void ((window as unknown as { simulator: Sim }).simulator.story.progress.step = 'dive'));
    await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('marina-0-seaPickle') !== undefined)).toBe(true);
    await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.walker, game.entryPoint('marina-0-seaPickle', -1));
      game.interact();
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('marina-0-seaPickle');
    const fire = page.getByRole('button', { name: 'Fire' });
    await expect(fire).toBeVisible();
    // The renderer takes the shots each frame: count them as they're fired.
    await page.evaluate(() => {
      const w = window as unknown as { simulator: Sim; fired: number };
      const list = w.simulator.game.shots;
      const push = list.push.bind(list);
      w.fired = 0;
      list.push = (...shots) => ((w.fired += shots.length), push(...shots));
    });
    const shots = () => page.evaluate(() => (window as unknown as { fired: number }).fired);
    const before = await shots();
    const box = (await fire.boundingBox())!;
    // Held a moment, as a thumb would.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(shots).toBeGreaterThan(before);
    await page.mouse.up();
  });
});

type Seat = { mode: string; speed: number; steer: number; throttle: number; brake: number; crashed: boolean };
/** What you're driving or flying, and its controls. */
const seat = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const p = game.current!.physics as unknown as { speed: number; crashed?: boolean; controls: { steer: number; throttle: number; brake: number } };
    return { mode: game.mode, speed: p.speed, steer: p.controls.steer, throttle: p.controls.throttle, brake: p.controls.brake, crashed: Boolean(p.crashed) } as Seat;
  });

/** Stands you at the door of vehicle `id` (traffic off, nothing in the way) and presses Use to get in. */
async function boardByTouch(page: Page, id: string) {
  await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const door = game.entryPoint(id, -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
  }, id);
  await expect(page.getByRole('button', { name: 'Use', exact: true })).toHaveClass(/ready/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await expect.poll(async () => (await seat(page).catch(() => null))?.mode, { timeout: 30_000 }).toBe(id);
}

// specs/30-touch-controls.md#how-far-you-push and specs/05-flight.md#taxiing-by-touch
// Like the drags above, these run without touch emulation (Firefox's sends no pointer events for
// mouse drags, so the stick never moved there); ?input=touch gives the controls, pressed by click.
test.describe('how far the stick is pushed', () => {
  test.describe.configure({ timeout: 240_000 });

  async function stickCenter(page: Page) {
    const stick = (await page.getByRole('group', { name: 'Movement stick' }).boundingBox())!;
    return { cx: stick.x + stick.width / 2, cy: stick.y + stick.height / 2, reach: stick.width / 2 };
  }

  test('the phone stick takes the full enlarged radius to reach full input', async ({ page }) => {
    await playWithTouch(page, 'click');
    await skipDrawing(page);
    const stick = () => page.evaluate(() => (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator.game.stick);
    for (const [width, height] of [[390, 664], [844, 390], [667, 320]]) {
      await page.setViewportSize({ width, height });
      const { cx, cy } = await stickCenter(page);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await expect.poll(stick).toMatchObject({ x: 0, y: 0 });
      await page.mouse.up();

      const x = 140, y = height - 120;
      await page.mouse.move(x, y);
      await page.mouse.down();
      const { reach } = await stickCenter(page);
      expect(reach).toBeCloseTo(100.8, 1);
      const push = async () => (await stick())?.y;
      await page.mouse.move(x, y - 56);
      await expect.poll(push).toBeCloseTo(0.495, 2);
      await page.mouse.move(x, y - 101);
      await expect.poll(push).toBe(1);
      await page.mouse.up();
    }
  });

  test('a car steers and takes gas only as far as the stick is pushed', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off');
    await waitForPlay(page);
    // Without ?drivelog, nothing is recorded or offered.
    await expect(page.locator('#save-drive-log')).toHaveCount(0);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    const yours = await page.evaluate(() => (window as unknown as { simulator: { game: { layout: { yours: string } } } }).simulator.game.layout.yours);
    await boardByTouch(page, yours);
    const { cx, cy, reach } = await stickCenter(page);
    // A third of the way up and a little right: a little gas and a little steering, not full.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + reach / 4, cy - reach / 3, { steps: 4 });
    await expect.poll(async () => (await seat(page)).throttle, { timeout: 30_000 }).toBeGreaterThan(0.1);
    const s = await seat(page);
    expect(s.throttle).toBeLessThan(0.5);
    expect(s.steer).toBeGreaterThan(0.05);
    expect(s.steer).toBeLessThan(0.5);
    await page.mouse.up();
    // Let go: the keys and the push are gone.
    await expect.poll(async () => (await seat(page)).throttle, { timeout: 30_000 }).toBe(0);
  });

  // specs/30-touch-controls.md#how-far-you-push
  test('the stick centers where the thumb lands, so landing off-center starts no turn, and goes back when let go', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    const yours = await page.evaluate(() => (window as unknown as { simulator: { game: { layout: { yours: string } } } }).simulator.game.layout.yours);
    await boardByTouch(page, yours);
    const { cx, cy } = await stickCenter(page);
    const lands = { x: cx + 40, y: cy - 30 };
    await page.mouse.move(lands.x, lands.y);
    await page.mouse.down();
    // The ring moves under the thumb, and nothing is pushed.
    await expect.poll(async () => {
      const c = await stickCenter(page);
      return Math.hypot(c.cx - lands.x, c.cy - lands.y);
    }, { timeout: 30_000 }).toBeLessThan(1);
    const still = await page.evaluate(() => (window as unknown as { simulator: { game: { stick: { x: number; y: number } | null } } }).simulator.game.stick);
    expect(still).toEqual({ x: 0, y: 0, side: 0 });
    // From there, a push up and a little right: some gas, a little steering.
    await page.mouse.move(lands.x + 18, lands.y - 30, { steps: 4 });
    await expect.poll(async () => (await seat(page)).throttle, { timeout: 30_000 }).toBeGreaterThan(0.1);
    const s = await seat(page);
    expect(s.throttle).toBeLessThan(0.6);
    expect(s.steer).toBeGreaterThan(0.02);
    expect(s.steer).toBeLessThan(0.3);
    await page.mouse.up();
    await expect.poll(async () => {
      const c = await stickCenter(page);
      return Math.hypot(c.cx - cx, c.cy - cy);
    }, { timeout: 30_000 }).toBeLessThan(1);
  });

  // specs/30-touch-controls.md#how-far-you-push: in a car the easing straightens out with speed.
  test('the same push sideways steers a car more on the highway than parked, as a share of its steering', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    const yours = await page.evaluate(() => (window as unknown as { simulator: { game: { layout: { yours: string } } } }).simulator.game.layout.yours);
    await boardByTouch(page, yours);
    const { cx, cy, reach } = await stickCenter(page);
    // Half way right, past the 12% dead band: 0.275 of the steering, parked.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + reach * (0.12 + 0.5 * 0.88), cy, { steps: 4 });
    await expect.poll(async () => (await seat(page)).steer, { timeout: 30_000 }).toBeCloseTo(0.275, 2);
    // At 30 m/s the same push is 0.39 (kept rolling at that speed while the game reads it).
    const fast = async () => {
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
        const car = game.current!.physics as unknown as { body: { velocity: unknown; forward: { scale(v: number): unknown } } };
        car.body.velocity = car.body.forward.scale(30);
      });
      return seat(page);
    };
    await expect.poll(async () => {
      const s = await fast();
      return s.speed > 27 ? s.steer : 0;
    }, { timeout: 30_000 }).toBeGreaterThan(0.36);
    await page.mouse.up();
  });

  // specs/30-touch-controls.md#the-old-stick
  test('?steer=old keeps the old stick: fixed in its place, pushed from its middle', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off&steer=old');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    const yours = await page.evaluate(() => (window as unknown as { simulator: { game: { layout: { yours: string } } } }).simulator.game.layout.yours);
    await boardByTouch(page, yours);
    const { cx, cy } = await stickCenter(page);
    // Landing 30 px right of its middle is already a push: (30/56 − 0.15) / 0.85 of full right.
    await page.mouse.move(cx + 30, cy);
    await page.mouse.down();
    await expect.poll(async () => (await seat(page)).steer, { timeout: 30_000 }).toBeCloseTo((30 / 56 - 0.15) / 0.85, 2);
    const c = await stickCenter(page);
    expect(Math.hypot(c.cx - cx, c.cy - cy)).toBeLessThan(1);
    expect(await page.evaluate(() => (window as unknown as { simulator: { game: { stickScheme: string } } }).simulator.game.stickScheme)).toBe('old');
    await page.mouse.up();
  });

  // specs/30-touch-controls.md#drive-log
  test('with ?drivelog, the drive is recorded, finger and all, and the pause menu saves it', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off&drivelog');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    const yours = await page.evaluate(() => (window as unknown as { simulator: { game: { layout: { yours: string } } } }).simulator.game.layout.yours);
    await boardByTouch(page, yours);
    const { cx, cy } = await stickCenter(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 18, cy - 30, { steps: 4 });
    type Logged = { fx?: number; fy?: number; py?: number; gas: number; v: string };
    const fingered = () =>
      page.evaluate(() => {
        const { driveLog } = (window as unknown as { simulator: { driveLog: { log: { samples: Logged[] } } } }).simulator;
        return driveLog.log.samples.filter((s) => s.fx !== undefined);
      });
    await expect.poll(async () => (await fingered()).length, { timeout: 30_000 }).toBeGreaterThan(10);
    const last = (await fingered()).at(-1)!;
    expect(last.v).toBe(yours);
    expect(last.fx).toBeCloseTo(18, 0);
    expect(last.fy).toBeCloseTo(-30, 0);
    expect(last.py).toBeGreaterThan(0);
    expect(last.gas).toBeCloseTo(last.py!, 2);
    await page.mouse.up();

    await page.getByRole('button', { name: 'Pause' }).click();
    const save = page.getByRole('button', { name: /Save drive log \(0 runs\)/ });
    await expect(save).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
    expect(download.suggestedFilename()).toMatch(/^drive-log-.*\.json$/);
    const file = JSON.parse(await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8'));
    expect(file.kind).toBe('drive-log');
    expect(file.stick.reach).toBe(126);
    expect(file.samples.some((s: Logged) => s.fx !== undefined)).toBe(true);
  });

  // By mouse aim, the stick is the throttle and nose wheel (specs/05-flight.md#taxiing-by-touch).
  test('an airplane taxis at the speed the stick asks for, steers gently, and stops when let go', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off&flight=aim');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('tab', { name: 'Locations' }).click();
    await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await boardByTouch(page, 'jet');
    const { cx, cy, reach } = await stickCenter(page);
    // Halfway up the ring: past the dead band, asking for about 4 m/s.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - reach / 2, { steps: 4 });
    await expect.poll(async () => (await seat(page)).speed, { timeout: 60_000 }).toBeGreaterThan(3);
    // A slight push right steers the nose wheel a little, not full lock.
    await page.mouse.move(cx + reach / 5, cy - reach / 2, { steps: 2 });
    await expect.poll(async () => (await seat(page)).steer, { timeout: 30_000 }).toBeGreaterThan(0.05);
    const s = await seat(page);
    expect(s.steer).toBeLessThan(0.4);
    expect(s.speed).toBeLessThan(6);
    await page.mouse.up();
    // Let go: idle and brakes, down to a stop, and never tipped over.
    await expect.poll(async () => (await seat(page)).brake, { timeout: 30_000 }).toBeGreaterThan(0.5);
    await expect.poll(async () => Math.abs((await seat(page)).speed), { timeout: 60_000 }).toBeLessThan(0.3);
    expect((await seat(page)).crashed).toBe(false);
    expect((await seat(page)).throttle).toBe(0);
  });

  test('an airplane turns right around with the stick pushed to the side alone, at a walking pace', async ({ page }) => {
    await page.goto('/?quality=low&input=touch&traffic=off&flight=aim');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('tab', { name: 'Locations' }).click();
    await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await boardByTouch(page, 'jet');
    const heading = () =>
      page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
        return game.current!.physics.body.yaw;
      });
    const { cx, cy, reach } = await stickCenter(page);
    // All the way right, not forward at all: it creeps off and swings round.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + reach, cy, { steps: 4 });
    let turned = 0,
      last = await heading(),
      fastest = 0;
    await expect
      .poll(
        async () => {
          const now = await heading();
          turned -= Math.atan2(Math.sin(now - last), Math.cos(now - last));
          last = now;
          fastest = Math.max(fastest, (await seat(page)).speed);
          return turned;
        },
        { timeout: 120_000 },
      )
      .toBeGreaterThan(Math.PI);
    expect(fastest).toBeLessThan(4);
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await seat(page)).speed), { timeout: 60_000 }).toBeLessThan(0.3);
    expect((await seat(page)).crashed).toBe(false);
  });
});

/**
 * Puts long texts in everything that comes and goes, and measures before the next frame rewrites
 * them: which panels and controls overlap or leave the screen, and how much of it the panels cover.
 */
async function phoneLayout(page: Page) {
  // The pistol out shows the most buttons, and the ammo panel.
  await page.keyboard.press('Digit2');
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(page.locator('#weapon')).toBeVisible();
  return page.evaluate(() => {
    const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
    $('#location').textContent = 'Downtown Mill Valley · 12:11 PM';
    $('#activity').textContent = 'Driving';
    $('#objective').textContent = 'Talk to Mayor Rosa at Lytton Square';
    $('#record').textContent = 'Mayor Rosa · 0.2 mi NW';
    $('#speed').textContent = '0 mph';
    $('#details').textContent = 'Pavement';
    $('#prompt').textContent = 'Use · Enter Maluch 126p';
    $('#direction').hidden = false;
    $('#direction .arrow').textContent = '↰';
    $('#direction .text').textContent = 'Turn left onto Millwood Street';
    $('#direction .distance').textContent = '1,200 ft';
    const shown = [
      ...document.querySelectorAll<HTMLElement>(
        '#pause, #full-screen-corner, #touch .touch-menu, #touch .stick, #touch .tb, .instrument, #direction, #prompt',
      ),
    ]
      .map((e) => ({ name: e.id || e.className || e.textContent!, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0);
    const overlaps: string[] = [];
    for (const [i, a] of shown.entries())
      for (const b of shown.slice(i + 1))
        if (a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom)
          overlaps.push(`${a.name} / ${b.name}`);
    const outside = shown.filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight).map((e) => e.name);
    const panels = shown.filter(({ name }) => /instrument|direction|prompt/.test(name));
    const coverage = panels.reduce((sum, { box }) => sum + box.width * box.height, 0) / (innerWidth * innerHeight);
    // Every button but ⋯, which may be smaller (44 px).
    const buttons = shown.filter(({ name }) => /\btb\b/.test(name));
    const smallest = Math.min(...buttons.filter(({ name }) => !/tb-actions/.test(name)).map(({ box }) => box.width));
    const actions = buttons.find(({ name }) => /tb-actions/.test(name))!.box.width;
    return { overlaps, outside, coverage, smallest: Math.min(smallest, actions >= 44 ? Infinity : actions) };
  });
}

test.describe('on a phone held upright', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 664 } });

  test('the panels, prompt and controls do not overlap, and leave most of the view', async ({ page }) => {
    await playWithTouch(page);
    const { overlaps, outside, coverage, smallest } = await phoneLayout(page);
    expect(overlaps).toEqual([]);
    expect(outside).toEqual([]);
    expect(coverage).toBeLessThanOrEqual(0.2);
    expect(smallest).toBeGreaterThanOrEqual(56);
    // The prompt sits just above the stick, on the left, not over the middle of the view.
    const prompt = (await page.locator('#prompt').boundingBox())!;
    const stick = (await page.locator('#touch .stick').boundingBox())!;
    expect(stick.width).toBeCloseTo(201.6, 1);
    expect(prompt.x).toBeLessThan(stick.x + 4);
    expect(prompt.x + prompt.width).toBeLessThan(390 / 2 + 1);
    expect(stick.y - (prompt.y + prompt.height)).toBeGreaterThanOrEqual(0);
    expect(stick.y - (prompt.y + prompt.height)).toBeLessThan(16);
  });

  test('the view opens up to see about as far across as a square screen, not a telephoto slice', async ({ page }) => {
    await playWithTouch(page);
    await page.waitForTimeout(500);
    const across = await page.evaluate(() => {
      const lens = (window as unknown as { simulator: { cameraRig: { camera: { camera: { fov: number } } } } }).simulator.cameraRig.camera.camera;
      return (2 * Math.atan(Math.tan((lens.fov * Math.PI) / 360) * (innerWidth / innerHeight)) * 180) / Math.PI;
    });
    // A fixed 60° up and down left about 37° across.
    expect(across).toBeGreaterThan(50);
  });
});

// In Safari with its address and tab bars (an iPhone 17 Pro, an iPhone SE), and from the Home Screen.
for (const [name, width, height] of [
  ['in Safari', 874, 290],
  ['in Safari on a small phone', 667, 320],
  ['from the Home Screen', 932, 430],
] as const) {
  test.describe(`on a phone held sideways ${name}`, () => {
    test.use({ hasTouch: true, viewport: { width, height } });

    test('Play is in view, and the panels, prompt and controls do not overlap and leave most of the view', async ({ page }) => {
      await page.goto('/?quality=low&input=touch');
      await waitForPlay(page);
      const play = (await page.getByRole('button', { name: 'Play' }).boundingBox())!;
      expect(play.y + play.height).toBeLessThanOrEqual(height);
      await page.getByRole('button', { name: 'Play' }).tap();
      await expect(page.locator('#hud')).toBeVisible();
      const { overlaps, outside, coverage, smallest } = await phoneLayout(page);
      expect(overlaps).toEqual([]);
      expect(outside).toEqual([]);
      expect(coverage).toBeLessThanOrEqual(0.25);
      expect(smallest).toBeGreaterThanOrEqual(56);
    });
  });
}

// On a bike with the pistol out, the status panel shows the Vehicle bar above Health, and the ammo
// panel under it moves down to stay clear (specs/14-car-damage.md#condition).
for (const [name, width, height] of [
  ['upright', 390, 664],
  ['sideways on a small phone', 667, 320],
] as const) {
  test.describe(`on a phone held ${name}, on a bike`, () => {
    test.use({ hasTouch: true, viewport: { width, height } });

    test('the status panel with its Vehicle bar and the ammo panel do not overlap', async ({ page }) => {
      await playWithTouch(page);
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: { entryPoint(id: string, side: number): { x: number; y: number; z: number }; walker: object } } }).simulator;
        Object.assign(game.walker, game.entryPoint('bmx', -1));
      });
      await expect(page.locator('#prompt')).toContainText('BMX');
      await page.keyboard.press('KeyE');
      await expect(page.locator('#mode')).toHaveText('BMX');
      await page.keyboard.press('Digit2');
      await expect(page.locator('#ammo')).toContainText('Pistol');
      await expect(page.locator('#condition-row')).toBeVisible();
      await expect(page.locator('#condition-value')).toHaveText('100%');
      const boxes = async () =>
        page.evaluate(() => [document.querySelector('#hud .mode')!, document.getElementById('weapon')!].map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
      await expect
        .poll(async () => {
          const [status, ammo] = await boxes();
          return ammo.left >= status.right || ammo.right <= status.left || ammo.top >= status.bottom || ammo.bottom <= status.top;
        })
        .toBe(true);
      const [, ammo] = await boxes();
      expect(ammo.bottom).toBeLessThanOrEqual(height);
    });
  });
}

// The compass strip while you fly (specs/05-flight.md#the-compass), with the directions' sign above it.
for (const [name, width, height] of [
  ['a phone held upright', 390, 664],
  ['a phone held sideways', 874, 290],
  ['a small phone held sideways', 667, 320],
  ['an iPad', 1180, 820],
  ['an iPad held upright', 820, 1180],
] as const) {
  test.describe(`flying on ${name}`, () => {
    test.use({ hasTouch: true, viewport: { width, height } });

    test('the compass keeps clear of the panels and controls', async ({ page }) => {
      await playWithTouch(page);
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
        game.startFlight('plane', { x: 0, z: -2000, y: 900, yaw: 0, speed: 55 });
      });
      await expect(page.locator('#compass')).toBeVisible();
      await expect(page.locator('#compass')).toHaveAttribute('aria-label', /^Heading \d{3}/);
      const hit = await page.evaluate(() => {
        const sign = document.querySelector<HTMLElement>('#direction')!;
        sign.hidden = false;
        document.querySelector('#direction .text')!.textContent = 'Fly to Orange smoke · NE';
        document.querySelector('#direction .distance')!.textContent = '0.3 mi';
        // The longest there is, Red Flag Day's.
        const objective = document.querySelector<HTMLElement>('#objective')!;
        objective.textContent = 'Red Flag Day 2 / 6 out · Middle Green Gulch Trail · 4:49 left · homes near';
        const compass = document.querySelector('#compass')!;
        const panels = document.querySelectorAll<HTMLElement>('#pause, #full-screen-corner, #touch .touch-menu, #touch .stick, #touch .tb, #touch .lever, .instrument, #direction, #prompt');
        const overlaps = () => {
          const c = compass.getBoundingClientRect();
          if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) return ['off the screen'];
          return [...panels]
            .map((e) => ({ name: e.id || e.className || e.textContent!, b: e.getBoundingClientRect() }))
            .filter(({ b }) => b.width > 0 && b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom)
            .map((e) => e.name);
        };
        const hits = overlaps();
        if (innerWidth >= 600 && innerHeight > innerWidth) {
          // Force the extra line even on systems where the objective fits in two.
          objective.style.maxWidth = '16rem';
          const mission = document.querySelector('.mission')!.getBoundingClientRect();
          if (sign.getBoundingClientRect().top < mission.bottom) hits.push('directions / mission');
          hits.push(...overlaps());
          sign.hidden = true;
          hits.push(...overlaps());
        }
        return hits;
      });
      expect(hit).toEqual([]);
    });
  });
}

test.describe('full screen', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Headless Firefox has no full screen to enter');

  test('Settings fills the screen and leaves it', async ({ page }) => {
    await page.goto('/?quality=low&input=mouse');
    await waitForPlay(page);
    await openSettings(page);
    const button = page.locator('#full-screen');
    await expect(button).toHaveText('Full screen');
    await button.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    await expect(button).toHaveText('Exit full screen');
    await button.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
    await expect(button).toHaveText('Full screen');
  });

  test('a small button in the top right corner fills the screen and leaves it', async ({ page }) => {
    await page.goto('/?quality=low&input=mouse');
    await waitForPlay(page);
    const corner = page.locator('#full-screen-corner');
    const box = (await corner.boundingBox())!;
    const view = page.viewportSize()!;
    expect(view.width - (box.x + box.width)).toBeLessThanOrEqual(8);
    expect(box.y).toBeLessThanOrEqual(8);
    expect(box.width).toBeLessThanOrEqual(36);
    await expect(corner).toHaveAccessibleName('Full screen');
    await corner.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    await expect(corner).toHaveAccessibleName('Exit full screen');
    await corner.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('the corner button stays while playing, clear of the mission, and fills the screen', async ({ page }) => {
      await playWithTouch(page);
      const corner = page.locator('#full-screen-corner');
      await expect(corner).toBeVisible();
      await expect(corner).toHaveAccessibleName('Full screen');
      const [button, mission] = [(await corner.boundingBox())!, (await page.locator('.mission').boundingBox())!];
      expect(button.y + button.height <= mission.y || button.x >= mission.x + mission.width).toBe(true);
      await corner.tap();
      await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
      // Still playing.
      expect(await paused(page)).toBe(false);
      await expect(corner).toHaveAccessibleName('Exit full screen');
    });
  });

  test.describe('on an iPhone', () => {
    test.use({
      hasTouch: true,
      viewport: { width: 874, height: 290 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
    });

    test('the menu says to add the game to the Home Screen, and nothing offers a full screen Safari cannot do', async ({ page }) => {
      // Safari on the iPhone has no full screen for a page.
      await page.addInitScript(() => Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }));
      await page.goto('/?quality=low&input=touch');
      await waitForPlay(page);
      await expect(page.locator('#full-screen-tip')).toContainText('Add to Home Screen');
      await expect(page.locator('#full-screen-corner')).toBeHidden();
      await openSettings(page, true);
      await expect(page.locator('#full-screen')).toBeHidden();
    });

    test('started from the Home Screen, it says nothing', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
        Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true });
      });
      await page.goto('/?quality=low&input=touch');
      await waitForPlay(page);
      await expect(page.locator('#full-screen-tip')).toBeHidden();
    });
  });
});

test('the page is a web app that opens full screen', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(new URL(href!, page.url()).href)).json();
  expect(manifest).toMatchObject({ name: 'Anything Simulator', display: 'fullscreen', start_url: './' });
  for (const icon of manifest.icons) expect((await request.get(new URL(icon.src, new URL(href!, page.url())).href)).ok()).toBe(true);
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await request.get(new URL(touchIcon!, page.url()).href)).ok()).toBe(true);
});

test('a mouse device has no touch controls', async ({ page }) => {
  await page.goto('/?quality=low&input=mouse');
  await waitForPlay(page);
  await expect(page.getByRole('group', { name: 'Movement stick' })).toBeHidden();
});

test.describe('on an emulated tablet', () => {
  test.use({ hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium emulates mobile devices');

  test('a touch screen with no mouse gets touch controls without being told', async ({ page }) => {
    await page.goto('/?quality=low');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await locked(page)).toBe(false);
  });
});

test.describe('a touch screen that reports a fine pointer, as iPads with Apple Pencil support do', () => {
  test.use({ hasTouch: true });

  test('a finger tap on Play plays with touch controls', async ({ page }) => {
    // Desktop browsers report a fine main pointer, like the iPad's media queries the first build trusted.
    await page.goto('/?quality=low');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await paused(page)).toBe(false);
    expect(await locked(page)).toBe(false);
  });
});

test('a mouse device has no Pause button', async ({ page }) => {
  await page.goto('/?quality=low&input=mouse');
  await waitForPlay(page);
  await expect(page.locator('#pause')).toBeHidden();
});
