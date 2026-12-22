import type { Traffic } from '../../src/gameplay/traffic';
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
};

/** Stands you (on foot) at a point. */
async function walkTo(page: Page, x: number, z: number, yaw = 0) {
  await page.evaluate(
    ([x, z, yaw]) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.walker, { x, z, y: world.ground(x, z, 1e4).y, yaw });
    },
    [x, z, yaw],
  );
  await advanceTime(page, 300);
}

/** Talks to someone and says yes. */
async function agree(page: Page, speaker: string, yes: string) {
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText(speaker);
  for (let i = 0; i < 6 && (await page.locator('#dialogue').isVisible()); i++) {
    const answer = page.locator('#dialogue-choices button', { hasText: yes });
    await ((await answer.count()) ? answer : page.locator('#dialogue-choices button').first()).click();
  }
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
}

test('race a time trial, find Biscuit, deliver a pizza and take a photo', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);

  // Into the Maluch, then into the Miller Avenue Sprint's start gate.
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const place = async (x: number, z: number, yaw: number) => {
    await page.evaluate(
      ([x, z, yaw]) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const car = game.car!;
        car.place(world, x, z, yaw);
      },
      [x, z, yaw],
    );
  };
  const trial = await page.evaluate(() => {
    const t = (window as unknown as { simulator: Sim }).simulator.activities.map.trials[0];
    return { start: t.start, gate: t.gates[0], gates: t.gates.length };
  });
  const yaw = Math.atan2(-trial.start.dx, -trial.start.dz);
  await place(trial.start.x, trial.start.z, yaw);
  await advanceTime(page, 1800);
  await expect(page.locator('#prompt')).toHaveText('E · Race Miller Avenue Sprint');
  // E: dark, behind the line, and 3-2-1, with the gas down and going nowhere.
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#cut')).toBeVisible();
  await expect(page.locator('#cut')).toHaveText('Miller Avenue Sprint');
  await expect(page.locator('#objective')).toHaveText(/Miller Avenue Sprint · get ready/);
  await expect(page.locator('#countdown')).toBeHidden();
  await page.keyboard.down('w');
  await advanceTime(page, 1200);
  await expect(page.locator('#countdown')).toHaveText('3');
  await advanceTime(page, 1000);
  await expect(page.locator('#countdown')).toHaveText('2');
  const line = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active);
  const past = (line.x - trial.start.x) * trial.start.dx + (line.z - trial.start.z) * trial.start.dz;
  expect(past).toBeLessThan(-2);
  expect(past).toBeGreaterThan(-4);
  await page.keyboard.up('w');
  await advanceTime(page, 2200);
  await expect(page.locator('#countdown')).toBeHidden();
  await expect(page.locator('#objective')).toHaveText(new RegExp(`checkpoint 1 / ${trial.gates}`));
  await place(trial.gate.x, trial.gate.z, yaw);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(new RegExp(`checkpoint 2 / ${trial.gates}`));
  // Delete races it again from the start gate (R is only the gun's reload).
  await page.keyboard.press('Backspace');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Miller Avenue Sprint · get ready/);
  const back = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active);
  expect(Math.hypot(back.x - trial.start.x, back.z - trial.start.z)).toBeLessThan(4);
  // With a best run saved, the checkpoint shows the split against it.
  await page.evaluate(() => {
    const { activities } = (window as unknown as { simulator: Sim }).simulator;
    const t = activities.map.trials[0];
    activities.progress.trials[t.id] = { best: t.gates.length * 90, medal: null, splits: t.gates.map((_, i) => (i + 1) * 90) };
  });
  await advanceTime(page, 3500);
  await place(trial.gate.x, trial.gate.z, yaw);
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toHaveText(/Checkpoint 1 \/ \d+ · .* · \d+\.\d s ahead of your best/);
  await expect(page.locator('#objective')).toHaveText(/checkpoint 2 \/ .* · \d+\.\d s ahead$/);
  // X asks first, and a second X ends it (specs/24-activities.md#ending-early).
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toHaveText('Press X again to end Miller Avenue Sprint');
  await expect(page.locator('#objective')).toHaveText(/Miller/);
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toHaveText('Ended Miller Avenue Sprint');
  await expect(page.locator('#objective')).not.toHaveText(/Miller/);

  // Out of the car and over to Maya.
  await page.keyboard.press('e');
  await advanceTime(page, 500);
  const maya = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.maya);
  await walkTo(page, maya.x + 1.5, maya.z);
  await agree(page, 'Maya', "I'll find him!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Find Biscuit/);
  const dog = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.dog!);
  await walkTo(page, dog.x + 1, dog.z);
  await expect(page.locator('#objective')).toHaveText(/Bring Biscuit back to Maya/);
  await walkTo(page, maya.x + 2, maya.z + 2);
  const rescues = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.rescues);
  expect(rescues).toBe(1);

  // Chef Gio's first order, delivered on foot.
  const gio = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.gio);
  await walkTo(page, gio.x + 1.5, gio.z);
  await agree(page, 'Chef Gio', "Let's go!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Deliver the pizza · .* · 1 \/ 5/);
  const target = await page.evaluate(() => {
    const { activities, game } = (window as unknown as { simulator: Sim }).simulator;
    return activities.objective(game)!.target!;
  });
  await walkTo(page, target.x, target.z);
  await expect(page.locator('#objective')).toHaveText(/2 \/ 5/);
  // The pause menu's End button ends the shift, asked first.
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  const end = page.locator('#end-running');
  await expect(end).toHaveText('End the pizza shift');
  const asked: string[] = [];
  page.once('dialog', (d) => {
    asked.push(d.message());
    void d.accept();
  });
  await end.click();
  await expect.poll(() => asked).toEqual(['End the pizza shift?']);
  await expect(end).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running)).toBeNull();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);

  // A photo from the first spot, facing its subject.
  const spot = await page.evaluate(() => {
    const s = (window as unknown as { simulator: Sim }).simulator.activities.map.photos[0];
    return { x: s.x, z: s.z, yaw: Math.atan2(-(s.subject.x - s.x), -(s.subject.z - s.z)) };
  });
  await walkTo(page, spot.x, spot.z, spot.yaw);
  await advanceTime(page, 1500);
  await page.keyboard.press('p');
  await advanceTime(page, 300);
  const photos = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.photos.length);
  expect(photos).toBe(1);

  await page.keyboard.press('j');
  await advanceTime(page, 100);
  await expect(page.locator('#journal-photos')).toHaveText(/^1 \//);
  await expect(page.locator('#journal-errands')).toContainText('Biscuit found 1 time');
  await expect(page.locator('#journal-errands')).toContainText('1 pizza delivered');
  await expect(page.locator('#journal-album figure')).toHaveCount(1);
  await expect(page.locator('#journal-album img')).toHaveCount(1);
});

test('on a BMX with the pistol out, R only reloads and Delete races the time trial again', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bmx', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('BMX');
  // Into the Miller Avenue Sprint's start gate, as in a car.
  const trial = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.trials[0].start);
  const yaw = Math.atan2(-trial.dx, -trial.dz);
  const place = (x: number, z: number) =>
    page.evaluate(
      ([x, z, yaw]) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        game.car!.place(world, x, z, yaw);
      },
      [x, z, yaw],
    );
  await place(trial.x, trial.z);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/Miller Avenue Sprint · get ready/);
  await advanceTime(page, 4500);
  await expect(page.locator('#objective')).toHaveText(/checkpoint 1 \//);
  // The pistol out, one shot fired.
  await page.keyboard.press('2');
  await advanceTime(page, 300);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 11 / 12');
  // R reloads it, and the run goes on.
  await page.keyboard.press('r');
  await advanceTime(page, 2500);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 12 / 12');
  await expect(page.locator('#objective')).toHaveText(/checkpoint 1 \//);
  // Delete puts the bike back in the start gate and counts down again.
  await page.keyboard.press('Backspace');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Miller Avenue Sprint · get ready/);
  const back = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.active);
  expect(Math.hypot(back.x - trial.x, back.z - trial.z)).toBeLessThan(2);
});

test('a race clears its road of traffic, and gives it back when it ends', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, world, activities } = (window as unknown as { simulator: Sim }).simulator;
    const { start } = activities.map.trials[0];
    game.car!.place(world, start.x, start.z, Math.atan2(-start.dx, -start.dz));
  });
  await advanceTime(page, 1000);
  const cars = () =>
    page.evaluate(() => {
      const { traffic, activities } = (window as unknown as { simulator: Sim & { traffic: Traffic } }).simulator;
      // On the course: Miller Avenue itself runs on past the finish.
      const { points } = activities.map.trials[0];
      const on = (c: { x: number; z: number }) =>
        points.some((b, i) => {
          if (!i) return false;
          const a = points[i - 1], dx = b.x - a.x, dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < b.width / 2;
        });
      return { here: traffic.cars.filter(on).length, all: traffic.cars.length };
    });
  await expect.poll(async () => { await advanceTime(page, 1000); return (await cars()).here; }, { timeout: 40_000 }).toBeGreaterThan(0);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await cars()).here).toBe(0);
  await advanceTime(page, 15_000);
  const racing = await cars();
  expect(racing.here).toBe(0);
  expect(racing.all).toBeGreaterThan(0);
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await page.keyboard.press('x');
  await expect.poll(async () => { await advanceTime(page, 5000); return (await cars()).here; }, { timeout: 60_000 }).toBeGreaterThan(0);
});

test('a finished time trial raced again has its ghost to chase, until the race ends', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // The finish brought up to 60 m from the start, down the straight.
  await page.evaluate(() => {
    const { game, world, activities } = (window as unknown as { simulator: Sim }).simulator;
    const t = activities.map.trials[0], { start } = t;
    t.gates = [{ ...t.gates[0], x: start.x + start.dx * 60, z: start.z + start.dz * 60, radius: 14 }];
    game.car!.place(world, start.x, start.z, Math.atan2(-start.dx, -start.dz));
  });
  const ghost = () => page.evaluate(() => (window as unknown as { simulator: { trialGhost: { shown: { model: string; x: number; z: number } | null } } }).simulator.trialGhost.shown);
  const ahead = async () => {
    const g = await ghost();
    return page.evaluate((g) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      return g ? Math.hypot(g.x - game.active.x, g.z - game.active.z) : -1;
    }, g);
  };
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 4500);
  expect(await ghost()).toBeNull();
  await page.keyboard.down('w');
  await expect.poll(async () => { await advanceTime(page, 500); return page.locator('#objective').textContent(); }, { timeout: 40_000 }).not.toContain('Miller Avenue Sprint');
  await page.keyboard.up('w');
  expect(await page.evaluate(() => localStorage.getItem('anything-simulator.trial-ghosts.v1'))).toContain('"path"');

  await page.keyboard.press('Backspace');
  await advanceTime(page, 1000);
  await expect(page.locator('#objective')).toHaveText(/Miller Avenue Sprint · get ready · chasing 0:\d\d\.\d in the Maluch 126p/);
  expect(await ghost()).toBeNull();
  // Go, and it leaves without you.
  await advanceTime(page, 4000);
  const off = await ahead();
  expect(off).toBeGreaterThan(0);
  await advanceTime(page, 1500);
  expect(await ahead()).toBeGreaterThan(off + 3);
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await page.keyboard.press('x');
  await advanceTime(page, 300);
  expect(await ghost()).toBeNull();
});
