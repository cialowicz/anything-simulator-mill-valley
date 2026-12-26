import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, jumpTo, look, openSettings, startPlaying, skipDrawing } from './controls';

// Flight controls (specs/59-flight-controls.md): the click is an aircraft's primary action and
// Q its secondary, in every aircraft.

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: import('../../src/gameplay/simulation').Simulation };

test('in the F-16, a tap of Q fires a Sidewinder, holding it looks for a target, and F fires nothing', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  await expect(page.locator('#keys')).toContainText('Click gun · Q missile (hold to lock on)');
  await expect(page.locator('#ammo')).toHaveText(/^M61 Vulcan · Q Sidewinder/);
  // The rails take turns: the next missile's side flips with each launch.
  const rail = () => page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.entry('base-f16-0') as unknown as { pods?: { side: number } }).pods?.side ?? 0);
  await page.keyboard.press('f');
  await advanceTime(page, 300);
  expect(await rail()).toBe(0);
  await page.keyboard.press('q');
  await advanceTime(page, 100);
  expect(await rail()).toBe(1);
  // Held, the seeker comes on and locks onto a Humvee put 600 m ahead.
  const seeker = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.seeker.state);
  expect(await seeker()).toBe('off');
  await advanceTime(page, 1600);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const { position, forward } = game.entry('base-f16-0')!.physics.body;
    const humvee = game.entry('base-humvee-0')!;
    const at = position.addScaled(forward, 600);
    // Its parking spot too, or, out of your sight, it's sent back there.
    humvee.spot = { ...humvee.spot, x: at.x, z: at.z, yaw: humvee.physics.body.yaw };
    humvee.physics.body.wake();
    humvee.physics.body.position = at;
  });
  await page.keyboard.down('q');
  await advanceTime(page, 400);
  expect(await seeker()).toBe('locking');
  await expect(page.locator('#ammo')).toContainText('Locking…');
  await advanceTime(page, 1200);
  expect(await seeker()).toBe('locked');
  await expect(page.locator('#ammo')).toContainText('LOCK, let go to fire');
  // Ejecting with a lock puts it away, tone and all (it used to sing on for good).
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const { body } = game.plane!;
    body.velocity = body.forward.scale(20);
    game.interact();
    game.interact();
  });
  await advanceTime(page, 200);
  expect(await seeker()).toBe('off');
  await page.keyboard.up('q');
  await advanceTime(page, 200);
  expect(await rail()).toBe(1);
});

test('in the Cal Fire tanker, holding the click pours retardant', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('cargo', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('C-130 Cal Fire tanker');
  await expect(page.locator('#keys')).toContainText('Click drops retardant');
  // Count where it lands: on the ground it coats around the airplane at once.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = window as unknown as { coats: number };
    w.coats = 0;
    const before = game.onRetardant;
    game.onRetardant = (x, z, r) => {
      w.coats++;
      before?.(x, z, r);
    };
  });
  const coats = () => page.evaluate(() => (window as unknown as { coats: number }).coats);
  await page.keyboard.down('u');
  await advanceTime(page, 500);
  await page.keyboard.up('u');
  await advanceTime(page, 300);
  expect(await coats()).toBe(0);
  await page.mouse.down();
  await advanceTime(page, 500);
  await page.mouse.up();
  await advanceTime(page, 300);
  expect(await coats()).toBeGreaterThan(0);
});

// specs/59-flight-controls.md#steps: Pro and Arcade on touch: the stick is the yoke, the lever
// beside the buttons the throttle, the brakes below idle and the rudder sideways.
test('on touch, Arcade flies by the stick and the throttle lever', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  const use = page.getByRole('button', { name: 'Use', exact: true });
  await expect(use).toHaveClass(/ready/);
  await use.click();
  await advanceTime(page, 300);
  const seat = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const c = game.plane!.controls;
      return { flight: game.flight, yoking: game.yoking, roll: game.yokeRoll, pitch: game.yokePitch, throttle: c.throttle, brake: c.brake, steer: c.steer };
    });
  expect(await seat()).toMatchObject({ flight: 'arcade', yoking: true });
  await expect(page.locator('#objective')).toContainText('Pull the stick back to take off · throttle lever up');

  // The lever: about three quarters up is about two thirds power.
  const lever = page.getByRole('slider', { name: 'Throttle' });
  await expect(lever).toBeVisible();
  // The lever shows the power, so the panel's throttle gauge doesn't (specs/05-flight.md#the-hud-in-the-air).
  await expect(page.locator('#power-gauge')).toBeHidden();
  const box = (await lever.boundingBox())!;
  const at = (up: number) => box.y + box.height * (1 - up);
  const mid = box.x + box.width / 2;
  await page.mouse.move(mid, at(0.25));
  await page.mouse.down();
  await page.mouse.move(mid, at(0.75), { steps: 4 });
  await advanceTime(page, 100);
  let s = await seat();
  expect(s.throttle).toBeGreaterThan(0.6);
  expect(s.throttle).toBeLessThan(0.7);
  await expect(lever).toHaveAttribute('aria-valuenow', String(Math.round(s.throttle * 100)));
  // Pushed sideways, it's the rudder, the nose wheel on the ground; let go, it springs back and the power stays.
  await page.mouse.move(mid + box.width, at(0.75), { steps: 3 });
  await advanceTime(page, 100);
  expect((await seat()).steer).toBeGreaterThan(0.3);
  await page.mouse.up();
  await advanceTime(page, 100);
  s = await seat();
  expect(s.steer).toBe(0);
  expect(s.throttle).toBeGreaterThan(0.6);
  // Below idle, the brakes: full at the very bottom, whichever way Firefox rounds to whole pixels.
  await page.mouse.move(mid, at(0.75));
  await page.mouse.down();
  await page.mouse.move(mid, at(0), { steps: 6 });
  await advanceTime(page, 100);
  s = await seat();
  expect(s.throttle).toBe(0);
  expect(s.brake).toBeGreaterThan(0.9);
  await expect(lever).toContainText('BRK');
  await page.mouse.up();

  // The stick is the yoke, nothing else: pushed left and back, it rolls left and pulls the nose up.
  const vp = page.viewportSize()!;
  const sx = vp.width * 0.15,
    sy = vp.height * 0.75;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx - 72, sy + 54, { steps: 4 });
  await advanceTime(page, 100);
  s = await seat();
  expect(s.roll).toBeLessThan(-0.3);
  expect(s.pitch).toBeGreaterThan(0.2);
  expect(s.steer).toBe(0);
  expect(s.throttle).toBe(0);
  await page.mouse.up();
  await advanceTime(page, 100);
  s = await seat();
  expect([s.roll, s.pitch]).toEqual([0, 0]);

  // Mouse aim, picked in Settings: the lever goes, the stick the throttle again.
  await page.getByRole('button', { name: 'Pause' }).click();
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Airplanes' }).selectOption('Mouse aim');
  await page.getByRole('button', { name: 'Resume' }).click();
  await advanceTime(page, 100);
  expect((await seat()).flight).toBe('aim');
  await expect(lever).toBeHidden();
  await expect(page.locator('#power-gauge')).toBeVisible();
  await expect(page.locator('#objective')).toContainText('stick forward for power');
});

// Arcade by the mouse: banked and let go, it holds the bank and its height, the turn coordinated.
// specs/59-flight-controls.md#on-touch: a thumb reaches full rudder both ways, and a near miss has the
// lever rather than turning the view. Upright on a phone, the screen's edge used to stop it a third of the way right.
for (const [name, width, height] of [
  ['a phone held upright', 393, 635],
  ['a phone held sideways', 852, 340],
  ['a small phone held sideways', 667, 320],
  ['an iPad held upright', 820, 1106],
] as const) {
  test.describe(`on ${name}`, () => {
    test.use({ hasTouch: true });

    test('a finger drags the lever to full rudder both ways and full power, clear of everything else', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Touches are sent through Chromium devtools');
      test.setTimeout(120_000);
      await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
      // `startPlaying` sets its own size.
      await page.setViewportSize({ width, height });
      // The first visit's tip has a button of its own over the middle.
      await page.locator('#touch-tip-ok').click();
      await skipDrawing(page);
      await advanceTime(page, 300);
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        Object.assign(game.walker, game.entryPoint('plane', -1));
      });
      await advanceTime(page, 300);
      await page.getByRole('button', { name: 'Use', exact: true }).click();
      await advanceTime(page, 300);
      const lever = page.getByRole('slider', { name: 'Throttle and rudder' });
      await expect(lever).toBeVisible();
      await expect(lever).toContainText('Rudder');
      expect(await page.evaluate(() => innerWidth)).toBe(width);
      const box = (await lever.boundingBox())!;

      const cdp = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ ...at, id: 1 }] : [] });
      /** Drags a finger from one point to another, and reads the lever with the finger still down, then lifts it. */
      const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
        await touch('touchStart', from);
        for (const share of [0.25, 0.5, 0.75, 1]) await touch('touchMove', { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
        await advanceTime(page, 100);
        const read = await page.evaluate(() => {
          const { game } = (window as unknown as { simulator: Sim }).simulator;
          return { ...game.lever, looking: game.touchLooking, lit: document.querySelector('#touch .lever')!.className };
        });
        await touch('touchEnd');
        await advanceTime(page, 100);
        return read;
      };
      const cx = box.x + box.width / 2;
      const idle = box.y + box.height * 0.75;
      const right = await drag({ x: cx, y: idle }, { x: Math.min(width - 4, cx + 70), y: idle });
      expect(right.rudder).toBe(1);
      expect(right.lit).toContain('steer-right');
      const left = await drag({ x: cx, y: idle }, { x: cx - 70, y: idle });
      expect(left.rudder).toBe(-1);
      expect(left.lit).toContain('steer-left');
      // Just beside it, the finger still has the lever, and the view stays put.
      const missed = await drag({ x: box.x - 14, y: idle }, { x: box.x - 14, y: box.y });
      expect(missed.power).toBe(1);
      expect(missed.looking).toBe(false);

      // Long words in the panels and prompt, and a Retry button, as in a flight challenge: nothing overlaps the lever or the flight panel.
      const overlaps = await page.evaluate(() => {
        const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
        $('#details').textContent = '2,610 ft up · ↓ 1,610 ft/min · Gear moving · Flaps take-off';
        $('#prompt').textContent = '⚠ Stall! Lower the nose and add throttle';
        $('#prompt').hidden = false;
        const retry = document.createElement('button');
        retry.className = 'tb tb-retry';
        retry.textContent = 'Retry';
        $('#touch .touch-buttons').append(retry);
        const shown = [...document.querySelectorAll<HTMLElement>('#pause, #touch .touch-menu, #touch .stick, #touch .lever, #touch .lever-word, #touch .tb, .instrument, #direction, #prompt')]
          .map((e) => ({ name: e.id || e.className, box: e.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0);
        const found = shown.filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight).map((e) => `${e.name} off the screen`);
        for (const [i, a] of shown.entries())
          for (const b of shown.slice(i + 1)) {
            const pair = `${a.name} / ${b.name}`;
            if (!/lever|telemetry|prompt|tb-retry/.test(pair) || /^lever.* \/ lever/.test(pair)) continue;
            if (a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom) found.push(pair);
          }
        return found;
      });
      expect(overlaps).toEqual([]);
    });
  });
}

test('Arcade holds the bank and height it is left at', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=arcade');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // Put in the air, cruising, as the flight tests do.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.plane!;
    const b = p.body;
    b.position = b.position.add(b.up.scale(600));
    b.velocity = b.forward.scale(50);
    p.airborne = true;
    p.engine = 0.75;
    p.controls = { ...p.controls, throttle: 0.75 };
  });
  const flying = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const b = game.plane!.body;
      const local = b.orientation.unrotate(b.velocity);
      return { bank: (-Math.asin(b.right.y) * 180) / Math.PI, height: b.position.y, slip: (Math.atan2(local.x, -local.z) * 180) / Math.PI, flight: game.flight };
    });
  expect((await flying()).flight).toBe('arcade');
  await expect(page.locator('#keys')).toContainText('Arcade yoke (pull back to climb, let go to hold) · C center');
  await expect(page.locator('#keys')).not.toContainText('trim');
  // A nudge right on the mouse yoke (a third of its travel), then back to the middle.
  await look(page, 120, 0);
  await advanceTime(page, 900);
  await look(page, -120, 0);
  await advanceTime(page, 1500);
  const rolled = await flying();
  expect(rolled.bank).toBeGreaterThan(10);
  await advanceTime(page, 6000);
  const later = await flying();
  expect(Math.abs(later.bank - rolled.bank)).toBeLessThan(4);
  expect(Math.abs(later.height - rolled.height)).toBeLessThan(15);
  expect(Math.abs(later.slip)).toBeLessThan(2);
});

// specs/05-flight.md#lift-off: at flying speed, a slight pull takes it off the pavement, well
// before the runway's end, rather than sticking to it.
test('Arcade: rolling at flying speed, a slight pull lifts the Cessna off the runway', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=arcade');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // Rolling down the runway at 1.3 times its stall speed, on the power that about keeps it there.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.plane!;
    const world = game.world as import('../../src/world/map').MillValley;
    const [a, b] = world.airfield.centerline;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length;
    p.place(world, a.x + ux * 100, a.z + uz * 100, Math.atan2(-ux, -uz));
    p.body.wake();
    p.body.velocity = p.body.forward.scale(1.3 * p.stallSpeed);
    p.engine = 0.4;
    p.controls = { ...p.controls, throttle: 0.4 };
  });
  const rolling = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const p = game.plane!;
      const { x, z } = p.body.position;
      return { airborne: p.airborne, crashed: p.crashed, clearance: p.clearance, over: (game.world as import('../../src/world/map').MillValley).onRunway(x, z) };
    });
  await advanceTime(page, 500);
  expect((await rolling()).airborne).toBe(false);
  // The mouse a seventh of the way back.
  await look(page, 0, 50);
  await advanceTime(page, 4500);
  const up = await rolling();
  expect(up).toMatchObject({ airborne: true, crashed: false, over: true });
  expect(up.clearance).toBeGreaterThan(1);
});

// specs/59-flight-controls.md#helicopters-pro-and-arcade: Pro, the mouse is the cyclic and A/D the pedals.
test('Pro: the MD 500 lifts off on W, flies forward on the mouse cyclic, and D turns it', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('MD 500 helicopter');
  await expect(page.locator('#keys')).toContainText('Mouse cyclic (turns it) · C center · W/S collective · A/D pedals');
  await advanceTime(page, 7000);
  await driveFor(page, ['w'], 2600);
  await advanceTime(page, 3000);
  const heli = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const h = game.plane!;
      const b = h.body;
      return { y: b.position.y, ahead: -(b.velocity.x * Math.sin(b.yaw) + b.velocity.z * Math.cos(b.yaw)), yaw: b.yaw, pitch: Math.asin(b.forward.y), roll: game.yokeRoll, cyclic: game.yokePitch };
    });
  const up = await heli();
  expect(up.y).toBeGreaterThan(10);
  // Push the mouse forward a third of the way: the nose keeps tipping down while it's held there
  // (at a third of Pro's 1.2 rad/s)...
  await look(page, 0, -120);
  await advanceTime(page, 400);
  expect((await heli()).cyclic).toBeLessThan(-0.3);
  // ...and C centers it, holding the tilt it got to.
  await page.keyboard.press('c');
  await advanceTime(page, 200);
  const tipped = await heli();
  expect(tipped.cyclic).toBe(0);
  expect(tipped.pitch).toBeLessThan(-0.08);
  // Tipped about 0.1 rad, it speeds up at about 1 m/s².
  await advanceTime(page, 5000);
  expect((await heli()).ahead).toBeGreaterThan(up.ahead + 3);
  // D, the right pedal, turns the nose right.
  const before = (await heli()).yaw;
  await driveFor(page, ['d'], 1000);
  const turned = Math.atan2(Math.sin((await heli()).yaw - before), Math.cos((await heli()).yaw - before));
  expect(turned).toBeLessThan(-0.3);
});

// The Apache's gun follows the look while the right button is held, the cyclic staying put.
test('Arcade: in the Apache, the right button looks around and the gun follows, the cyclic staying put', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=arcade');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-apache-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('AH-64 Apache');
  const gun = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      return { yaw: game.current!.turret?.yaw ?? 0, roll: game.yokeRoll, look: game.lookYaw };
    });
  await advanceTime(page, 1000);
  const ahead = await gun();
  expect(Math.abs(ahead.yaw)).toBeLessThan(0.1);
  // Held, the mouse turns the view and the gun with it, not the cyclic.
  await page.mouse.down({ button: 'right' });
  await advanceTime(page, 100);
  await look(page, 300, 0);
  await advanceTime(page, 1500);
  const looking = await gun();
  expect(looking.roll).toBe(0);
  expect(looking.look).toBeLessThan(-0.3);
  expect(Math.abs(looking.yaw)).toBeGreaterThan(0.3);
  // Let go: the view looks ahead again, and the gun swings back.
  await page.mouse.up({ button: 'right' });
  await advanceTime(page, 1500);
  const back = await gun();
  expect(back.look).toBe(0);
  expect(Math.abs(back.yaw)).toBeLessThan(0.1);
});

test('the airborne touch glider responds to the stick without a throttle lever', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
  await page.setViewportSize({ width: 1232, height: 720 });
  await page.locator('#touch-tip-ok').click();
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.startFlight('glider', { x: 100, y: 1500, z: 0, yaw: 0, speed: 18 });
  });
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText(/Hang glider/);
  await expect(page.locator('#details')).toContainText('no engine');
  await expect(page.getByRole('slider', { name: 'Throttle' })).toBeHidden();
  const state = () => page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { roll: game.yokeRoll, pitch: game.yokePitch, bank: game.plane!.body.right.y };
  });
  await page.mouse.move(160, 540);
  await page.mouse.down();
  await page.mouse.move(268, 630, { steps: 4 });
  await advanceTime(page, 500);
  const turn = await state();
  expect(turn.roll).toBeGreaterThan(0.4);
  expect(turn.pitch).toBeGreaterThan(0.4);
  expect(turn.bank).toBeLessThan(-0.05);
  await page.mouse.up();
  await advanceTime(page, 100);
  expect(await state()).toMatchObject({ roll: 0, pitch: 0 });
});
