// Muir Woods (specs/55-muir-woods.md): fast-travel there, walk through the arch onto the
// boardwalk, step into the hollow redwood, talk to Ranger Ash, and find the place on the
// Activities tab; then ride the Canopy Line's first zip line in a timed run, braking in, and
// start the run over with R; take a mountain bike at the foot of the trail back up; find the lost hiker at dusk and bring them back, and count a redd
// in winter; and after Tide Pools find the Last Clutch glowing up the creek at night and smash it.
// Through the keyboard and the menus.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, jumpTo, skipDrawing, startPlaying, until } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  app: import('playcanvas').AppBase;
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
};

/** Where you stand: your spot, your height over the ground's, and how far to the arch, the boardwalk and the hollow's middle. */
async function where(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const site = world.muirWoods!;
    const w = game.walker;
    return {
      x: w.x,
      z: w.z,
      lift: w.y - world.terrain.heightAt(w.x, w.z),
      arch: Math.hypot(w.x - site.arch.x, w.z - site.arch.z),
      boardwalk: site.boardwalkClearance(w.x, w.z),
      hollow: Math.hypot(w.x - site.hollow.x, w.z - site.hollow.z),
      room: site.hollow.room,
      mode: game.mode,
    };
  });
}

test('fast-travel to Muir Woods, walk the boardwalk, step into the hollow redwood and talk to Ranger Ash', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  // On the plaza, facing the arch, under the place's name.
  const arrived = await where(page);
  expect(arrived.mode).toBe('foot');
  expect(arrived.arch).toBeLessThan(25);
  await expect(page.locator('#location')).toContainText('Muir Woods');

  // Through the arch and on along the boardwalk, up on its planks.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const a = world.muirWoods!.arch;
    // Two meters on the plaza side of the arch, facing through it.
    Object.assign(game.walker, { x: a.x + Math.sin(a.yaw) * 2, z: a.z + Math.cos(a.yaw) * 2, yaw: a.yaw });
  });
  await driveFor(page, ['w'], 6000);
  const walked = await where(page);
  expect(walked.arch, 'went on through the arch').toBeGreaterThan(5);
  expect(walked.boardwalk, 'on the boardwalk').toBeLessThan(0);
  expect(walked.lift, 'up on the planks').toBeGreaterThan(0.12);

  // The two-sided, arched leaves still share one instanced mesh.
  const bed = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    const ferns = app.root.findByName('Muir Woods ferns') as import('playcanvas').Entity;
    const meshes = ferns.render!.meshInstances;
    return { batches: meshes.length, plants: meshes[0].instancingCount, vertices: meshes[0].mesh!.primitive[0].count };
  });
  expect(bed).toMatchObject({ batches: 1, vertices: 84 });
  expect(bed.plants).toBeGreaterThan(0);

  // In at the hollow redwood's opening.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const h = world.muirWoods!.hollow;
    const out = h.outer + 2.5;
    Object.assign(game.walker, { x: h.x - Math.sin(h.yaw) * out, z: h.z - Math.cos(h.yaw) * out, yaw: h.yaw + Math.PI });
  });
  await advanceTime(page, 200);
  await driveFor(page, ['w'], 2600);
  const inside = await where(page);
  expect(inside.hollow, 'inside the hollow').toBeLessThan(inside.room);

  // Ranger Ash by the kiosk says welcome.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText('Ranger Ash');
  await expect(page.locator('#dialogue-text')).toContainText('Canopy Line');

  // The Activities tab has a Muir Woods section with Ash's row.
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  await expect(panel.getByRole('heading', { name: 'Muir Woods' })).toBeVisible();
  await expect(panel).toContainText('Ranger Ash');
});

/** On the zip line: which line, how far along and how far to go, m, the speed, m/s, and whether you've stalled. */
async function riding(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const z = game.walker.zip;
    if (!z) return null;
    const cable = world.muirWoods!.course!.lines[z.line].cable;
    return { line: z.line, d: z.ride.d, left: cable.length - z.ride.d, v: z.ride.v, stalled: z.ride.stalled };
  });
}

test('ride the Canopy Line: a timed run from Ranger Ash, clip on, brake in through the red flag, and R to start over', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  // Ash sends you up for a timed run.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: 'Timed run' }).click();
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: "Let's go!" }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 600);
  await expect(page.locator('#objective')).toContainText('clip onto the first line');
  const launch = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = world.muirWoods!.course!.decks[0];
    return { off: Math.hypot(game.walker.x - d.x, game.walker.z - d.z), outer: d.outer, lift: game.walker.y - d.y };
  });
  expect(launch.off, 'on the launch deck').toBeLessThan(launch.outer);
  expect(Math.abs(launch.lift), 'standing on its floor').toBeLessThan(0.3);

  // Walk to the post until E clips on, and clip on: the clock starts.
  await page.keyboard.down('w');
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.game.eAction()?.kind === 'clip', 6, undefined, 100);
  await page.keyboard.up('w');
  // Once the run's message has had its time, the prompt says what E does.
  await until(page, () => document.getElementById('prompt')!.textContent!.includes('E · Clip on'), 8, undefined, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await riding(page))?.line).toBe(0);
  await expect(page.locator('#objective')).toContainText('line 1 / 12');

  // The mouse turns the view, not the rider hanging along the cable.
  const look = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const before = game.walker.yaw;
    game.look(160, 0);
    return { lookYaw: game.lookYaw, turned: game.walker.yaw - before };
  });
  expect(Math.abs(look.lookYaw), 'the view turned').toBeGreaterThan(0.2);
  expect(look.turned, 'the body did not').toBe(0);

  // Down the line hands-off, braking through the red flag's stretch, pulling in if you stall.
  for (let k = 0; k < 400; k++) {
    const r = await riding(page);
    if (!r) break;
    const brake = r.left < 24 && r.v > 3.2;
    await page.keyboard[brake ? 'down' : 'up']('s');
    await page.keyboard[r.stalled ? 'down' : 'up']('w');
    await advanceTime(page, 100);
  }
  await page.keyboard.up('s');
  await page.keyboard.up('w');
  // The run takes the arrival on the next frame.
  await advanceTime(page, 200);
  const landed = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = world.muirWoods!.course!.decks[1];
    return { zip: game.walker.zip, arrivals: game.zipArrivals, off: Math.hypot(game.walker.x - d.x, game.walker.z - d.z), outer: d.outer };
  });
  expect(landed.zip, 'unclipped').toBeNull();
  expect(landed.arrivals.count).toBe(1);
  expect(landed.arrivals.speed, 'came in smooth').toBeLessThanOrEqual(4);
  expect(landed.off, 'on the next deck').toBeLessThan(landed.outer);
  await expect(page.locator('#objective')).toContainText('line 2 / 12');

  // Delete starts the run over from the launch deck.
  await page.keyboard.press('Backspace');
  await advanceTime(page, 400);
  await expect(page.locator('#objective')).toContainText('clip onto the first line');
  const back = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = world.muirWoods!.course!.decks[0];
    return Math.hypot(game.walker.x - d.x, game.walker.z - d.z) - d.outer;
  });
  expect(back, 'back on the launch deck').toBeLessThan(0);
});

test('the ride back up: a mountain bike at the landing deck, taken with E at the foot of the Canopy Line Trail', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  // Beside the first bike, facing it.
  const bike = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const trail = world.muirWoods!.canopyTrail;
    const v = game.entry('canopy-bike-1')!.physics.body.position;
    const at = { x: v.x + 1.2, z: v.z };
    game.travel({ x: at.x, z: at.z, yaw: Math.atan2(-(v.x - at.x), -(v.z - at.z)) });
    return { trail: trail.length, toTrail: Math.hypot(v.x - trail[0].x, v.z - trail[0].z) };
  });
  expect(bike.trail, 'the trail is laid').toBeGreaterThan(2);
  expect(bike.toTrail, 'the bike waits at its foot').toBeLessThan(10);
  await advanceTime(page, 400);
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.game.eAction() !== null, 4, undefined, 100);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('canopy-bike-1');
});

/** Up to Ranger Ash, E, and pick `choice` and then "Let's go!". */
async function askAsh(page: Page, choice: string) {
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: choice }).click();
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: "Let's go!" }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
}

test("find Ranger Ash's lost hiker at dusk: E to help them up, and they follow you back to Ash", async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  await askAsh(page, 'Find a lost hiker');
  await expect(page.locator('#objective')).toContainText('Find the lost hiker');
  // The clock moved on to dusk: a quarter hour before a summer sunset, 8 pm.
  const hour = await page.evaluate(() => (window as unknown as { simulator: { clock: { base: number } } }).simulator.clock.base);
  expect(hour).toBeGreaterThan(19.7);
  expect(hour).toBeLessThan(19.9);

  // Beside them, E helps them up.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const h = activities.hiker!;
    game.travel({ x: h.x + 2.2, z: h.z, yaw: Math.PI / 2 });
  });
  await until(page, () => document.getElementById('prompt')!.textContent!.includes('Help the hiker'), 8, undefined, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toContainText('Bring the hiker back to Ranger Ash');

  // Staged near Ash with the hiker just behind (rather than the long walk back): walk on, and they follow you in.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    const fx = Math.sin(a.yaw),
      fz = Math.cos(a.yaw);
    // 16 m out in front of Ash, facing Ash; the hiker 2 m farther out.
    const yaw = Math.atan2(-fx, -fz);
    game.travel({ x: a.x - fx * 16, z: a.z - fz * 16, yaw });
    Object.assign(activities.hiker!, { x: a.x - fx * 18, z: a.z - fz * 18 });
  });
  await advanceTime(page, 300);
  await page.keyboard.down('w');
  await until(
    page,
    () => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const a = activities.map.ash;
      return Math.hypot(game.walker.x - a.x, game.walker.z - a.z) < 4 || !activities.running;
    },
    10,
    undefined,
    100,
  );
  await page.keyboard.up('w');
  await until(page, () => !(window as unknown as { simulator: Sim }).simulator.activities.running, 15, undefined, 200);
  const saved = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.hikers);
  expect(saved?.found).toBe(1);
  expect(saved?.stars).toBeGreaterThanOrEqual(1);
});

test("count salmon for Ranger Ash in winter: P from the bank, facing a redd, counts it", async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&season=winter');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  await askAsh(page, 'Count salmon');
  await expect(page.locator('#objective')).toContainText('Salmon count · 0 / 5 redds');

  // On the bank 10 m from the first redd, out of the water, facing it.
  await page.evaluate(() => {
    const { game, world, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.running;
    if (r?.kind !== 'salmon') throw new Error('no count');
    const d = r.redds[0];
    const site = world.muirWoods!;
    let best = { x: d.x, z: d.z, score: -Infinity };
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * Math.PI * 2;
      const x = d.x + Math.cos(t) * 10,
        z = d.z + Math.sin(t) * 10;
      // Dry, and not much higher than the redd (a clear view down to it).
      const score = Math.min(site.creekDistance(x, z, 12), 6) - Math.abs(world.terrain.heightAt(x, z) - d.y) * 0.5;
      if (score > best.score) best = { x, z, score };
    }
    game.travel({ x: best.x, z: best.z, yaw: Math.atan2(-(d.x - best.x), -(d.z - best.z)) });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('p');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toContainText('Salmon count · 1 / 5 redds');
});

test('The Last Clutch: after Tide Pools a glow up Redwood Creek at night; smash it, and Ranger Ash thanks you', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  // Tide Pools is done, and it's night.
  await page.evaluate(() => {
    const s = (window as unknown as { simulator: Sim & { story: { progress: { step: string } }; clock: { setting: string } } }).simulator;
    s.story.progress.step = 'boat';
    s.clock.setting = 'night';
  });
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  // Ash mentions it.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-text')).toContainText('green light up the creek at night');
  await page.locator('#dialogue-choices button', { hasText: 'Maybe later' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);

  // Up the creek: the cluster and its column of light are there.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const c = world.muirWoods!.clutch!;
    game.travel({ x: c.x + 6, z: c.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 800);
  const seen = await page.evaluate(() => {
    const s = (window as unknown as { simulator: Sim & { monsters: { monsters: { kind: string; tag?: string }[] }; app: { root: { findByName(n: string): unknown } } } }).simulator;
    return { clutch: s.monsters.monsters.filter((m) => m.tag === 'woods:clutch').length, eggs: s.app.root.findByName('Egg cluster') !== null, beam: s.app.root.findByName('Last Clutch beam') !== null };
  });
  expect(seen).toEqual({ clutch: 1, eggs: true, beam: true });
  // Nothing to fight here: no monster warning.
  await expect(page.locator('#threat')).toBeHidden();

  // Smashed: the glow is out, kept in the story.
  await page.evaluate(() => {
    const { monsters } = (window as unknown as { simulator: { monsters: { monsters: { tag?: string }[]; hit(m: unknown, d: number, from: { x: number; z: number }, you: boolean, weapon: string): void } } }).simulator;
    for (const m of monsters.monsters.filter((q) => q.tag === 'woods:clutch')) monsters.hit(m, 9999, { x: 0, z: 0 }, true, 'bat');
  });
  await advanceTime(page, 300);
  const after = await page.evaluate(() => {
    const s = (window as unknown as { simulator: Sim & { story: { progress: { clutch?: boolean } }; app: { root: { findByName(n: string): unknown } } } }).simulator;
    return { smashed: s.story.progress.clutch, beam: s.app.root.findByName('Last Clutch beam') !== null };
  });
  expect(after).toEqual({ smashed: true, beam: false });

  // Ash thanks you.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-text')).toContainText("The creek's clear. The coho will thank you too!");
});
