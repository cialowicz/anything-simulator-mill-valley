import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, place, skipDrawing, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  story: import('../../src/gameplay/story').Story;
};

test('talk to Mayor Rosa, open the journal, and find a place and an acorn', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Talk to Mayor Rosa/);
  // Walk up beside the mayor.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const m = story.map.characters.mayor;
    Object.assign(game.walker, { x: m.x + 2, z: m.z });
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toHaveText('E · Talk to Mayor Rosa');
  await page.keyboard.down('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue')).toBeVisible();
  await expect(page.locator('#dialogue-speaker')).toHaveText('Mayor Rosa Alvarez');
  // E held a moment too long repeats, and stays on the first line.
  const first = await page.locator('#dialogue-text').textContent();
  for (let i = 0; i < 6; i++) await page.keyboard.down('e');
  await page.keyboard.up('e');
  await expect(page.locator('#dialogue-text')).toHaveText(first!);
  // Escape closes the talk without finishing it: the story stays where it was, and E starts it over.
  await page.keyboard.press('Escape');
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('meet');
  await expect(page.locator('#objective')).toHaveText(/Talk to Mayor Rosa/);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue')).toBeVisible();
  await expect(page.locator('#dialogue-text')).toHaveText(first!);
  // Read to the end, answering the question on the way.
  for (let i = 0; i < 8 && (await page.locator('#dialogue').isVisible()); i++) await page.locator('#dialogue-choices button').first().click();
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Check the monster sightings · 0 \/ 3/);

  await page.keyboard.press('j');
  await advanceTime(page, 100);
  await expect(page.locator('#journal')).toBeVisible();
  await expect(page.locator('#journal-mission')).toHaveText('Sightings');
  await expect(page.locator('#journal-finished')).toContainText('Strange Things');
  // On a short screen the journal scrolls, and its Close button stays in view at the bottom
  // (it sat at the end of the scroll, cut off).
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 900, height: 360 });
  const panel = (await page.locator('#journal').boundingBox())!;
  const close = (await page.locator('#journal-close').boundingBox())!;
  expect(await page.locator('#journal').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  expect(close.y + close.height).toBeLessThanOrEqual(panel.y + panel.height);
  expect(close.y).toBeGreaterThanOrEqual(panel.y);
  await page.setViewportSize(size);
  // With the mouse not to be had (Safari after Esc, or an unfocused window), closing the journal
  // leaves the game paused behind the menu, rather than running there unseen.
  await page.evaluate(() => {
    const real = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = async function () {
      Element.prototype.requestPointerLock = real;
      document.dispatchEvent(new Event('pointerlockerror'));
      throw new Error('refused');
    };
  });
  await page.locator('#journal-close').click();
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.paused)).toBe(true);
  await captureMouse(page, 'Resume');

  // Onto the first acorn and the farthest discovery from the start.
  const before = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const a = story.map.acorns[0];
    Object.assign(game.walker, { x: a.x, z: a.z });
    return story.progress.found.length;
  });
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const d = story.map.discoveries[story.map.discoveries.length - 1];
    Object.assign(game.walker, { x: d.x + 5, z: d.z });
  });
  await advanceTime(page, 300);
  const after = await page.evaluate(() => {
    const { story } = (window as unknown as { simulator: Sim }).simulator;
    return { acorns: story.progress.acorns.length, found: story.progress.found.length };
  });
  expect(after.acorns).toBe(1);
  expect(after.found).toBeGreaterThan(before);
});

// The climb up the Old Railroad Grade (specs/22-story.md#the-climb): Kai gets in and rides
// along, the Wreck's zombies turn up and its barricade stops the car until they're beaten, and
// the Goo is slippery.
test('with ?discover=off nothing is discovered, so standing at City Hall the prompt names Chief Ruiz at once', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&discover=off');
  await skipDrawing(page);
  type Sim = { activities: import('../../src/gameplay/activities').Activities; story: import('../../src/gameplay/story').Story };
  const ruiz = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.ruiz);
  await place(page, { x: ruiz.x + 1.5, z: ruiz.z, yaw: Math.PI / 2 });
  await advanceTime(page, 400);
  await expect(page.locator('#prompt')).toContainText('Chief Ruiz');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.found)).toEqual([]);
});

test('fight up the grade with Ranger Kai: the barricade holds until the zombies are beaten', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  // On The Nest, in your car, beside Kai at the foot of the grade.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.step = 'nest';
    const id = game.layout.yours;
    Object.assign(game.walker, game.entryPoint(id, -1));
    game.interact();
    const k = story.map.characters.ranger;
    game.entry(id)!.physics.place(game.world, k.x + 8, k.z + 8, 0);
  });
  await advanceTime(page, 400);
  await expect(page.locator('#aboard')).toContainText('Ranger Kai');
  await expect(page.locator('#objective')).toHaveText(/Fight your way up the grade to the nest/);

  // 30 m below the Wreck, facing up the grade: its zombies turn up, and Kai calls them.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const w = story.map.climb[0];
    game.entry(game.layout.yours)!.physics.place(game.world, w.x - w.dx * 30, w.z - w.dz * 30, Math.atan2(-w.dx, -w.dz));
  });
  await advanceTime(page, 300);
  const fight = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return game.monsters!.targets(0, 0, 1e6).length;
  });
  expect(fight).toBeGreaterThanOrEqual(6);
  // Past the zombies (running them over would win the fight), floor it into the barricade: the car stops short of it.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const w = story.map.climb[0];
    game.entry(game.layout.yours)!.physics.place(game.world, w.x - w.dx * 6, w.z - w.dz * 6, Math.atan2(-w.dx, -w.dz));
  });
  await driveFor(page, ['w'], 2000);
  const past = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const w = story.map.climb[0];
    const b = game.entry(game.layout.yours)!.physics.body.position;
    return (b.x - w.x) * w.dx + (b.z - w.z) * w.dz;
  });
  expect(past).toBeLessThan(0);

  // The zombies beaten, Kai winches it aside: the fight is won and the road is open.
  await page.evaluate(() => {
    const sim = (window as unknown as { simulator: Sim & { monsters: import('../../src/gameplay/monsters').Monsters } }).simulator;
    for (const m of sim.monsters.monsters.filter((m) => m.tag === 'climb:0')) sim.monsters.hit(m, 9999, { x: 0, z: 0 }, false);
  });
  await advanceTime(page, 300);
  const after = await page.evaluate(() => {
    const { story, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    const w = story.map.climb[0];
    const goo = story.map.climb[2];
    return {
      climb: story.progress.climb,
      solid: world.obstacles(w.x, w.z, 2).some((o) => o.box && Math.hypot(o.x - w.x, o.z - w.z) < 4),
      goo: world.gripAt!(goo.x, goo.z),
    };
  });
  expect(after.climb).toEqual([0]);
  expect(after.solid).toBe(false);
  expect(after.goo).toBe(0.25);
  await driveFor(page, ['w'], 4000);
  const beyond = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const w = story.map.climb[0];
    const b = game.entry(game.layout.yours)!.physics.body.position;
    return (b.x - w.x) * w.dx + (b.z - w.z) * w.dz;
  });
  expect(beyond).toBeGreaterThan(5);
});

// The nest fight (specs/22-story.md#the-nest-fight): armored until its pods are popped, then
// open, lobbing goo that knocks you over where its ring showed.
test('the nest fight: pop its pods, then it opens and lobs goo at you', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.step = 'nest';
    story.progress.climb = [0, 1, 2, 3];
    const n = story.map.nest;
    game.travel({ x: n.x + 30, z: n.z, yaw: 0 });
  });
  await advanceTime(page, 400);
  await expect(page.locator('#objective')).toHaveText(/Pop the glowing pods on the nest · 3 left/);
  const shell = await page.evaluate(() => {
    const sim = (window as unknown as { simulator: Sim & { monsters: import('../../src/gameplay/monsters').Monsters } }).simulator;
    const nest = sim.monsters.monsters.find((m) => m.kind === 'nest')!;
    const before = nest.health;
    sim.monsters.hit(nest, 100, { x: 0, z: 0 }, false);
    return before - nest.health;
  });
  expect(shell).toBeCloseTo(10, 5);
  await page.evaluate(() => {
    const sim = (window as unknown as { simulator: Sim & { monsters: import('../../src/gameplay/monsters').Monsters } }).simulator;
    for (const p of sim.monsters.monsters.filter((m) => m.kind === 'pod')) sim.monsters.hit(p, 9999, { x: 0, z: 0 }, false);
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/Destroy the nest · \d+%/);
  // A lob comes within 4 s: its ring shows, and it lands on you.
  const health = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.health);
  let ring = 0;
  for (let i = 0; i < 25 && !ring; i++) {
    await advanceTime(page, 200);
    ring = await page.evaluate(() => {
      const { story } = (window as unknown as { simulator: Sim }).simulator;
      return story.nestFx.rings(story.clockTime).length;
    });
  }
  expect(ring).toBeGreaterThan(0);
  await advanceTime(page, 1800);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.health)).toBeLessThan(health);
});

// On the road (specs/22-story.md#on-the-road): on the way to Kai, the Pack waits in the trees
// beside the road, still, until you come close; then they charge.
test('on the road to Kai: the Pack waits in the trees, then charges', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.step = 'source';
    const id = game.layout.yours;
    Object.assign(game.walker, game.entryPoint(id, -1));
    game.interact();
    const a = story.map.drives.find((d) => d.step === 'source')!.ambushes[0];
    game.entry(id)!.physics.place(game.world, a.x - a.dx * 150, a.z - a.dz * 150, Math.atan2(-a.dx, -a.dz));
  });
  await advanceTime(page, 300);
  type Pack = { held: number; out: number; notice: string };
  const pack = () =>
    page.evaluate((): Pack => {
      const sim = (window as unknown as { simulator: Sim & { monsters: import('../../src/gameplay/monsters').Monsters } }).simulator;
      const list = sim.monsters.monsters.filter((m) => m.tag === 'ambush:source:0' && m.state !== 'defeated');
      return { held: list.filter((m) => m.hold).length, out: list.length, notice: sim.game.notice };
    });
  const waiting = await pack();
  expect(waiting.out).toBe(6);
  expect(waiting.held).toBe(6);
  expect(waiting.notice).toMatch(/^📻 Ranger Kai: /);
  // Close by: they charge.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const a = story.map.drives.find((d) => d.step === 'source')!.ambushes[0];
    game.entry(game.layout.yours)!.physics.place(game.world, a.x - a.dx * 30, a.z - a.dz * 30, Math.atan2(-a.dx, -a.dz));
  });
  await advanceTime(page, 300);
  expect((await pack()).held).toBe(0);
});

// Skipping a dull drive (specs/22-story.md#skipping-a-dull-drive): the nest beaten, Y cuts to
// black and you're in Lytton Square with your car. No skip near by, nor on a drive with an ambush.
test('Y skips the dull drive home from the nest, cutting to Lytton Square with your car beside you', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.step = 'source';
    const id = game.layout.yours;
    Object.assign(game.walker, game.entryPoint(id, -1));
    game.interact();
    const n = story.map.nest;
    game.entry(id)!.physics.place(game.world, n.x + 30, n.z, 0);
  });
  await advanceTime(page, 300);
  // Far from Kai, but that drive has its ambushes: none offered, and Y does nothing.
  await expect(page.locator('#objective')).toHaveText(/Talk to Ranger Kai/);
  await expect(page.locator('#record')).not.toContainText('Skip the drive');
  await page.keyboard.press('y');
  await advanceTime(page, 200);
  await expect(page.locator('#cut')).toBeHidden();
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'home';
  });
  await advanceTime(page, 200);
  await expect(page.locator('#record')).toContainText('Y · Skip the drive');
  await page.keyboard.press('y');
  await expect(page.locator('#cut')).toContainText('A little later · Lytton Square');
  await advanceTime(page, 300);
  const there = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const rosa = story.placeOf('mayor');
    const car = game.entry(game.layout.yours)!.physics.body.position;
    return { mode: game.mode, rosa: Math.hypot(rosa.x - game.walker.x, rosa.z - game.walker.z), car: Math.hypot(car.x - game.walker.x, car.z - game.walker.z) };
  });
  expect(there.mode).toBe('foot');
  expect(there.rosa).toBeLessThan(25);
  expect(there.car).toBeLessThan(12);
  await expect(page.locator('#record')).not.toContainText('Skip the drive');
  // The black lifts.
  await expect(page.locator('#cut')).toBeHidden({ timeout: 20_000 });
});

// The ending (specs/22-story.md#the-ending): everyone gathered round Mayor Rosa, each with a
// line, and the Golden Pickle in the square once it's over.
test('the ending: all six have a line, and the Golden Pickle stands in the square', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.step = 'home';
    const r = story.map.characters.mayor;
    // In front of her: she faces (−sin yaw, −cos yaw).
    Object.assign(game.walker, { x: r.x - Math.sin(r.yaw) * 1.5, z: r.z - Math.cos(r.yaw) * 1.5 });
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await expect(page.locator('#dialogue')).toBeVisible();
  const speakers: string[] = [];
  for (let i = 0; i < 14 && (await page.locator('#dialogue').isVisible()); i++) {
    speakers.push((await page.locator('#dialogue-speaker').textContent())!);
    await page.locator('#dialogue-choices button').first().click();
  }
  await expect(page.locator('#dialogue')).toBeHidden();
  expect(speakers[0]).toBe('Mayor Rosa Alvarez');
  expect(speakers.at(-1)).toBe('Mayor Rosa Alvarez');
  for (const who of ['Ranger Kai Moana', 'Pilot Frank Fontaine', 'Coach Sam Lee', 'Dee Okafor, mechanic', 'Dr. Priya Patel']) expect(speakers).toContain(who);
  await advanceTime(page, 200);
  const after = await page.evaluate(() => {
    const { story, app } = (window as unknown as { simulator: Sim & { app: { root: { findByName(n: string): unknown } } } }).simulator;
    return { step: story.progress.step, pickle: Boolean(app.root.findByName('The Golden Pickle')) };
  });
  expect(after).toEqual({ step: 'done', pickle: true });
});
