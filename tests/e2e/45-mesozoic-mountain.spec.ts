import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, openSettings, startPlaying, skipDrawing, waitForPlay } from './controls';

// Mesozoic Mountain (specs/45-mesozoic-mountain.md): the landing on Angel Island, its tour
// cars, and the paddock fences.
test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

const read = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.current;
    return { mode: game.mode, model: e?.model ?? null, paint: e?.paint ?? null, x: game.active.x, z: game.active.z };
  });

test('fast-travel to the landing, take a tour car, and drive it into a paddock fence', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Angel Island Barracks' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mesozoic Mountain Landing', exact: true }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  await expect(page.locator('#location')).toHaveText(/^(Mesozoic Mountain|Perimeter Road) · /);
  // The park is drawn.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.root.findByName('Mesozoic Mountain') !== null)).toBe(true);

  // Walk up to a tour car and get in.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('park-tour-0', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const seated = await read(page);
  expect(seated).toMatchObject({ mode: 'park-tour-0', model: 'suv', paint: 0xe0b81e });

  // Set down 14 m from Brachiosaur Valley's fence, on the outside, facing it.
  const post = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const paddock = world.mesozoic!.paddocks[0];
    const runs = world.mesozoic!.fences[0];
    // The run whose ground is gentlest coming up to it from outside.
    const approach = runs.map(({ a, b }) => {
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const d = Math.hypot(m.x - paddock.x, m.z - paddock.z);
      const out = { x: (m.x - paddock.x) / d, z: (m.z - paddock.z) / d };
      const heights = [0, 4, 8, 12, 16].map((s) => world.terrain.heightAt(m.x + out.x * s, m.z + out.z * s));
      return { m, out, rise: Math.max(...heights) - Math.min(...heights) };
    });
    const { m, out } = approach.reduce((best, q) => (q.rise < best.rise ? q : best));
    // Forward is (−sin yaw, −cos yaw): toward the paddock.
    game.placeVehicle(m.x + out.x * 14, m.z + out.z * 14, Math.atan2(out.x, out.z));
    return { x: m.x, z: m.z, cx: paddock.x, cz: paddock.z };
  });
  await advanceTime(page, 1000);
  await driveFor(page, ['w'], 6000);
  const end = await read(page);
  // It reached the fence and stayed outside it.
  const fromMiddle = (p: { x: number; z: number }) => Math.hypot(p.x - post.cx, p.z - post.cz);
  expect(Math.hypot(end.x - post.x, end.z - post.z)).toBeLessThan(8);
  expect(fromMiddle(end)).toBeGreaterThan(fromMiddle(post));
});

const count = (page: Page, name: string) =>
  page.evaluate((name) => (window as unknown as { simulator: Sim }).simulator.app.root.find((e) => e.name === name && e.enabled).length, name);

/** A brachiosaurus set in the middle of its valley, and you 14 m south of it. */
async function atPaddock(page: Page) {
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.mesozoic!.paddocks[0];
    const brachio = game.dinos!.dinos.find((d) => d.species === 'brachio')!;
    Object.assign(brachio, { x: p.x, z: p.z, state: 'graze', timer: 1e9, speed: 0 });
    game.travel({ x: p.x, z: p.z + 14, yaw: 0 });
  });
  await advanceTime(page, 600);
}

test('feed a brachiosaurus, hide in a ranger hut, and be bitten with and without blood', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await atPaddock(page);
  expect(await count(page, 'Dinosaur')).toBeGreaterThan(0);
  // The field guide's news of a new kind comes first.
  await expect(page.locator('#prompt')).toContainText('New in your field guide');
  await advanceTime(page, 2600);
  await expect(page.locator('#prompt')).toHaveText('E · Feed the brachiosaurus');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.dinos!.dinos.some((d) => d.state === 'eat'))).toBe(true);

  // A hut's door: hide, then come out.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const h = world.mesozoic!.huts[0];
    game.travel({ x: h.x - Math.sin(h.yaw) * 2.4, z: h.z - Math.cos(h.yaw) * 2.4, yaw: h.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await expect(page.locator('#prompt')).toHaveText('E · Hide in the ranger hut');
  await page.keyboard.press('e');
  // The notice says you're hidden first.
  await advanceTime(page, 3500);
  await expect(page.locator('#prompt')).toHaveText('E · Come out');
  await page.keyboard.press('e');
  await advanceTime(page, 300);

  // A raptor's bite draws blood; with the setting off, none.
  const bite = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.bitten('raptor', 10));
  await bite();
  await advanceTime(page, 100);
  expect(await count(page, 'Blood')).toBeGreaterThan(10);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Blood and gore (dinosaur bites)').uncheck();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 25_000);
  await bite();
  await advanceTime(page, 100);
  expect(await count(page, 'Blood')).toBe(0);
});

type Story = Sim & {
  weather: { storm: number };
  clock: { hour: number; base: number; override: number | null };
  park: { lights: { on: string[] }; extras: { visitor: { x: number; z: number } }; offer(): string | null; objective(): { text: string; target: { x: number; z: number; label: string } | null } | null };
};

const lamps = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Story }).simulator.park.lights.on);

/** Puts you on foot at (x, z), facing `yaw`, and lets the world catch up. */
async function stand(page: Page, x: number, z: number, yaw = 0) {
  await page.evaluate(([x, z, yaw]) => (window as unknown as { simulator: Sim }).simulator.game.travel({ x, z, yaw }), [x, z, yaw] as const);
  await advanceTime(page, 300);
}

/** Puts every predator to sleep, so none interrupts. */
const hush = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    for (const d of game.dinos!.dinos) if (['rex', 'raptor', 'ptero', 'compy'].includes(d.species)) Object.assign(d, { state: 'asleep', timer: 1e9, holding: null });
  });

const press = async (page: Page, times = 1) => {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press('e');
    await advanceTime(page, 200);
  }
};

/** Reloads the page and plays on, paused as `startPlaying` leaves it. */
async function reloadAndPlay(page: Page) {
  await page.reload();
  await waitForPlay(page);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 60_000));
  await captureMouse(page, 'Play');
  await skipDrawing(page);
  await advanceTime(page, 500);
}

test('Blackout picks up where you were after a reload, and ending it clears that (specs/45-mesozoic-mountain.md#saving-your-place)', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await stand(page, 9983, 4308.2, Math.PI);
  await press(page);
  await expect(page.locator('#objective')).toContainText('Opening night');
  // The first stop, then a reload: the tour goes on from the second.
  const first = await page.evaluate(() => {
    const h = (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts[3];
    return { x: h.x, z: h.z };
  });
  await stand(page, first.x + 4, first.z);
  await advanceTime(page, 500);
  type Park = { park: { story: { state: { set(name: string, value: unknown): boolean; get(name: string): unknown } } } };
  const shared = (names: string[]) => page.evaluate((names) => names.map((n) => (window as unknown as { simulator: Park }).simulator.park.story.state.get(n)), names);
  expect(await shared(['bo:stage', 'bo:tour'])).toEqual(['tour', 1]);
  await reloadAndPlay(page);
  expect(await shared(['bo:stage', 'bo:tour'])).toEqual(['tour', 1]);
  // (Jamie and Officer Brooks still wait to be picked up there, before the next stop.)
  await expect(page.locator('#objective')).toContainText('Pick up Jamie and Officer Brooks');

  // At the generator with the can filled and primed once: a reload keeps all that, with the
  // storm on, the power out and the dinosaurs out of their pens.
  await page.evaluate(() => {
    const { state } = (window as unknown as { simulator: Park }).simulator.park.story;
    for (const [name, value] of [['bo:tour', 7], ['park:storm', true], ['park:power', false], ['bo:fuel', true], ['bo:fill', true], ['bo:prime', 1], ['bo:stage', 'generator']] as const) state.set(name, value);
  });
  await advanceTime(page, 500);
  await reloadAndPlay(page);
  await expect(page.locator('#objective')).toContainText('Prime the generator');
  await expect(page.locator('#objective')).toContainText('(1 / 2)');
  const after = await page.evaluate(() => {
    const { game, world, park } = (window as unknown as { simulator: Sim & Park }).simulator;
    const middles = world.mesozoic!.paddocks;
    const penned = game.dinos!.dinos.filter((d) => d.paddock >= 0);
    return {
      power: park.story.state.get('park:power'),
      storm: park.story.state.get('park:storm'),
      stillIn: penned.filter((d) => Math.hypot(d.x - middles[d.paddock].x, d.z - middles[d.paddock].z) < middles[d.paddock].radius * 0.9).length,
      penned: penned.length,
    };
  });
  expect(after).toEqual({ power: false, storm: true, stillIn: 0, penned: after.penned });
  expect(after.penned).toBeGreaterThan(0);
  expect(await lamps(page)).toEqual([]);

  // Ended from the menu's Activities, it's gone for good: a reload starts fresh.
  await page.evaluate(() => (window as unknown as { simulator: { park: { running(): { end(): void } | null } } }).simulator.park.running()!.end());
  await advanceTime(page, 500);
  await reloadAndPlay(page);
  expect(await page.evaluate(() => (window as unknown as { simulator: Park }).simulator.park.story.state.get('bo:stage'))).toBe('off');
  expect(await page.evaluate(() => localStorage.getItem('anything-simulator.blackout.v1'))).toBeNull();
});

test('Blackout, from the ranger post to the Apache', async ({ page, browserName }) => {
  test.setTimeout(720_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('park-apache') !== undefined)).toBe(false);

  await stand(page, 9983, 4308.2, Math.PI);
  await expect(page.locator('#prompt')).toHaveText('E · Start the island story');
  await press(page);
  await expect(page.locator('#objective')).toContainText('Opening night');
  // The founder welcomes you, no expense spared, and the lamps are lit.
  await expect(page.locator('#speech')).toContainText('Mr. Pemberton');
  await advanceTime(page, 6000);
  await expect(page.locator('#speech')).toContainText('spared no expense');
  // It's a night tour.
  await advanceTime(page, 5000);
  const hours = () => page.evaluate(() => {
    const { clock } = (window as unknown as { simulator: Story }).simulator;
    return { shown: clock.hour, base: clock.base };
  });
  expect((await hours()).shown).toBeCloseTo(22.5, 1);
  expect(await lamps(page)).toEqual(['road', 'exhibit', 'fence']);
  // Triceratops Flats, Brachiosaur Valley, then Stegosaur Ridge, as the sky darkens.
  const stops = await page.evaluate(() => {
    const huts = (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts;
    return [huts[3], huts[2], huts[4]].map((h) => ({ x: h.x, z: h.z }));
  });
  await stand(page, stops[0].x + 4, stops[0].z);
  // Jamie and Officer Brooks are waiting there, and the objective says to pick them up.
  await expect(page.locator('#objective')).toContainText('Pick up Jamie and Officer Brooks');
  // On foot, E would ask them along.
  await page.evaluate(() => {
    const { game, park } = (window as unknown as { simulator: Story }).simulator;
    const v = park.extras.visitor;
    game.travel({ x: v.x - 1.5, z: v.z, yaw: -Math.PI / 2 });
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toHaveText('E · Ask Jamie and Officer Brooks along');
  // Instead, a tour car pulls up beside them and stops, and they climb in.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('park-tour-0', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
    game.interact();
  });
  await advanceTime(page, 300);
  await expect(page.locator('#aboard li')).toHaveText(['Dr. Vance']);
  await page.evaluate(() => {
    const { game, park } = (window as unknown as { simulator: Story }).simulator;
    const v = park.extras.visitor;
    game.placeVehicle(v.x + 6, v.z, Math.PI / 2);
  });
  await advanceTime(page, 1500);
  await expect(page.locator('#aboard li')).toHaveText(['Dr. Vance', 'Jamie', 'Officer Brooks']);
  // All three are in the car: none of them is left standing beside it.
  expect(
    await page.evaluate(() => {
      const { park } = (window as unknown as { simulator: { park: { people: { actors: Map<string, { actor: { root: { enabled: boolean } } }> } } } }).simulator;
      return ['scientist', 'hiker', 'officer'].filter((who) => park.people.actors.get(who)!.actor.root.enabled);
    }),
  ).toEqual([]);
  await expect(page.locator('#objective')).toContainText('Opening night');
  await page.keyboard.press('e');
  await advanceTime(page, 500);
  await expect(page.locator('#aboard')).toBeHidden();
  await advanceTime(page, 12_000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Story }).simulator.weather.storm)).toBeGreaterThan(0.2);
  for (const s of stops.slice(1)) await stand(page, s.x + 4, s.z);
  // The storm breaks at the last stop, its lamps still lit along the road (specs/45-mesozoic-mountain.md#the-power-cut).
  await expect(page.locator('#objective')).toContainText('all three stops');
  expect(await lamps(page)).toEqual(['road', 'exhibit', 'fence']);
  // A moment later a bolt takes the power: the lamps stutter and go dark, and everyone works out
  // what happened before the new goal.
  await advanceTime(page, 4500);
  expect(await lamps(page)).toEqual([]);
  await expect(page.locator('#objective')).toContainText('lights just went out');
  const said = () => page.locator('#speech').textContent();
  for (let s = 0; s < 10 && !/odd|power|fences/.test((await said()) ?? ''); s++) await advanceTime(page, 500);
  expect(await said()).toMatch(/odd|power|fences/);
  for (let s = 0; s < 40 && !/Get to Fort McDowell/.test((await page.locator('#objective').textContent()) ?? ''); s++) await advanceTime(page, 500);
  await expect(page.locator('#objective')).toContainText('Get to Fort McDowell');
  // With the power out, no penned dinosaur is near its pen's middle any more.
  const stillIn = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const middles = world.mesozoic!.paddocks;
    return game.dinos!.dinos.filter((d) => d.paddock >= 0 && Math.hypot(d.x - middles[d.paddock].x, d.z - middles[d.paddock].z) < middles[d.paddock].radius * 0.9).length;
  });
  expect(stillIn).toBe(0);
  // The storm rolls in over everything.
  await advanceTime(page, 4000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Story }).simulator.weather.storm)).toBeGreaterThan(0.1);
  // A little way into the crossing, the T. rex stands in a flash, and everyone reacts (specs/45-mesozoic-mountain.md#sightings).
  // Among the trees here there's little in clear view: it may take a few seconds to find somewhere.
  // (Away from the hut, which hides everything from beside it.)
  await stand(page, stops[2].x + 14, stops[2].z);
  await advanceTime(page, 6000);
  // Only whether it's there: handing the whole actor back crashes Firefox's tab.
  const sighted = () => page.evaluate(() => (window as unknown as { simulator: { park: { silhouette: object | null } } }).simulator.park.silhouette !== null);
  for (let s = 0; s < 30 && !(await sighted()); s++) await advanceTime(page, 500);
  expect(await sighted()).toBe(true);
  await expect(page.locator('#speech')).toContainText(/WHAT WAS THAT|In the flash|Eyes on the road/);
  await hush(page);
  // At the fork, the T. rex stands in the road down the left branch, the way the directions point,
  // lit by a bolt; everyone shouts to go right, and the directions take the right branch
  // (specs/45-mesozoic-mountain.md#the-fork). Coming up Perimeter Road, 22 m short of the junction.
  const forkYaw = Math.atan2(-Math.sin(0.366), -Math.cos(0.366));
  expect(await page.evaluate(() => (window as unknown as { simulator: { park: { objective(): { avoid?: Set<unknown> } } } }).simulator.park.objective().avoid)).toBeUndefined();
  await stand(page, 10993.7 - Math.sin(0.366) * 22, 4740.5 - Math.cos(0.366) * 22, forkYaw);
  await advanceTime(page, 600);
  expect(await page.evaluate(() => (window as unknown as { simulator: { park: { objective(): { avoid?: Set<unknown> } } } }).simulator.park.objective().avoid?.size)).toBeGreaterThan(0);
  const atFork = await page.evaluate(() => {
    const { game, park } = (window as unknown as { simulator: Story & { park: { storm: { flash: number } } } }).simulator;
    const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
    return { x: rex.x, z: rex.z, flash: park.storm.flash };
  });
  // (Hushed above, it may be asleep on its feet; it's there all the same.)
  expect(Math.hypot(atFork.x - 11011.3, atFork.z - 4764.6)).toBeLessThan(3);
  await expect(page.locator('#speech')).toContainText(/LEFT|RIGHT|go right|watching us/);
  await hush(page);

  await stand(page, 11185, 4994.5, Math.PI);
  await hush(page);
  await expect(page.locator('#objective')).toContainText('fuel can');
  // At the generator the storm is at its height, and the mist closes in to 70 m, even on Low graphics.
  // (Hurried through the tour here, it broke weak, so it takes a while to build.)
  await advanceTime(page, 25_000);
  await hush(page);
  const fogEnd = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.scene.fog.end);
  expect(await fogEnd()).toBeCloseTo(70, -1);
  const fuel = await page.evaluate(() => {
    const h = (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts[1];
    return { x: h.x - Math.sin(h.yaw) * 2.6 + Math.cos(h.yaw) * 1.4, z: h.z - Math.cos(h.yaw) * 2.6 - Math.sin(h.yaw) * 1.4 };
  });
  await expect(page.locator('#objective')).toContainText('press E');
  // The raptors' kill lies by the way to the can: in blood with gore on, without it off (specs/45-mesozoic-mountain.md#at-the-generator).
  type Deer = { park: { deer: { deer: { actor: { root: { enabled: boolean } }; pool: { enabled: boolean }; wounds: { enabled: boolean } }[] } } };
  const deer = () =>
    page.evaluate(() => {
      const { park } = (window as unknown as { simulator: Deer }).simulator;
      return park.deer.deer.map((d) => ({ shown: d.actor.root.enabled, pool: d.pool.enabled, wounds: d.wounds.enabled }));
    });
  expect(await deer()).toEqual([1, 2].map(() => ({ shown: true, pool: true, wounds: true })));
  await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.gore = false));
  await advanceTime(page, 100);
  expect(await deer()).toEqual([1, 2].map(() => ({ shown: true, pool: false, wounds: false })));
  await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.gore = true));
  await stand(page, fuel.x + 1, fuel.z);
  await expect(page.locator('#prompt')).toHaveText('E · Take the fuel can');
  await press(page);
  // Then raptors stand in the trees in a flash, three of them.
  await advanceTime(page, 3000);
  expect(await page.evaluate(() => (window as unknown as { simulator: { park: { shapes: unknown[] | null } } }).simulator.park.shapes?.length)).toBe(3);
  await expect(page.locator('#speech')).toContainText(/By the trees|Raptors\. Three|They know we/);
  await stand(page, 11185, 4994.5, Math.PI);
  await expect(page.locator('#prompt')).toHaveText('E · Fill the generator');
  // Fill, prime twice, three breakers.
  await press(page, 6);
  expect(await lamps(page)).toEqual(['road', 'exhibit', 'fence']);
  // Now back to the landing (the chase on the way is its own test).
  await expect(page.locator('#objective')).toContainText('Drive back to the landing at Ayala Cove');
  await stand(page, 9983, 4300, Math.PI);
  // Round-up: the objective names the nearest stray's own pen and points at its fence.
  await expect(page.locator('#objective')).toContainText(/Lure the (T\. rex|raptors) home/);
  // Drive a tour car alongside the marked fence: E throws a flare out of the window.
  const goal = await page.evaluate(() => {
    const { game, park, world } = (window as unknown as { simulator: Story }).simulator;
    const target = park.objective()!.target!;
    const pen = world.mesozoic!.paddocks.find((p) => p.name === target.label)!;
    // The stray it's for is awake to follow.
    const stray = game.dinos!.strays().find((d) => d.paddock === world.mesozoic!.paddocks.indexOf(pen))!;
    Object.assign(stray, { state: 'graze', timer: 30, stamina: 900 });
    const door = game.entryPoint('park-tour-0', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
    game.interact();
    // Along the fence.
    const l = Math.hypot(target.x - pen.x, target.z - pen.z);
    const out = { x: (target.x - pen.x) / l, z: (target.z - pen.z) / l };
    game.placeVehicle(target.x + out.x, target.z + out.z, Math.atan2(out.z, -out.x));
    return { label: target.label, paddock: world.mesozoic!.paddocks.indexOf(pen) };
  });
  // Handbrake on (the fence runs along a slope), past the field guide's note of whatever's near.
  await page.keyboard.down('Space');
  await advanceTime(page, 5000);
  await expect(page.locator('#prompt')).toHaveText('E · Throw a flare out of the window');
  // On fire, E would get you out, not throw a flare.
  const onFire = await page.evaluate(() => {
    const { game, park } = (window as unknown as { simulator: Story }).simulator;
    const e = game.entry('park-tour-0')!;
    e.burning = 0;
    const offer = park.offer();
    delete e.burning;
    return { offer, after: park.offer() };
  });
  expect(onFire).toEqual({ offer: null, after: 'Throw a flare out of the window' });
  // And the objective says so, there at the lamp.
  await expect(page.locator('#objective')).toContainText('At the red lamp, press E');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await page.keyboard.up('Space');
  const after = await page.evaluate((paddock) => {
    const { game } = (window as unknown as { simulator: Story }).simulator;
    return { driving: game.mode !== 'foot', lured: game.dinos!.dinos.some((d) => d.paddock === paddock && !!d.lured) };
  }, goal.paddock);
  expect(after).toEqual({ driving: true, lured: true });
  // Walk them home for the test.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    for (const d of game.dinos!.strays()) Object.assign(d, { x: world.mesozoic!.paddocks[d.paddock].x, z: world.mesozoic!.paddocks[d.paddock].z });
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('radio');
  // With nothing left to lure, E gets you out again.
  await page.keyboard.press('e');
  if (await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.confirmingExit)) await page.keyboard.press('e');
  await advanceTime(page, 500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('foot');
  await hush(page);
  await stand(page, 10302, 4995.6, Math.PI);
  await press(page);
  await expect(page.locator('#objective')).toContainText('Camp Reynolds');
  const hut = await page.evaluate(() => {
    const h = (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts[7];
    return { x: h.x - Math.sin(h.yaw) * 2.4, z: h.z - Math.cos(h.yaw) * 2.4 };
  });
  await stand(page, hut.x, hut.z);
  await press(page);
  await advanceTime(page, 16_000);
  await expect(page.locator('#objective')).not.toContainText('Camp Reynolds');
  // Morning: the sun comes up to mid-morning, and the clock carries on from there.
  expect((await hours()).base).toBeGreaterThan(8.5);
  // The night wheels round to first light; the rest of the sunrise is unit tested (park-night.test.ts).
  await advanceTime(page, 12_000);
  const dawn = await hours();
  expect(dawn.shown).toBeGreaterThan(5);
  expect(dawn.shown).toBeLessThan(7);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('park-apache')?.model)).toBe('apache');
});

/** The pteranodon now after you: what it's doing, and whether it has arrived over you. */
const hunter = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const me = game.town().players[0].id;
    const d = game.dinos!.dinos.find((d) => d.species === 'ptero' && d.prey === me && ['circle', 'dive', 'carry', 'flee', 'asleep'].includes(d.state));
    return d ? { id: d.id, state: d.state as string, over: d.struck } : null;
  });

test('the island story shows the way: the ranger post first, then each stop by name, with arrows on the road', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Before the story, on the island, the objective is the ranger post, not the town's story.
  await stand(page, 9975, 4330, Math.PI);
  await expect(page.locator('#objective')).toHaveText('Start the island story at the ranger post');
  await expect(page.locator('#record')).toContainText('Ranger post');
  await stand(page, 9983, 4308.2, Math.PI);
  await press(page);
  await expect(page.locator('#objective')).toContainText('Opening night');
  // In a tour car, the first stop is named, and arrows lie on the road ahead along the route.
  const arrows = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      const e = app.root.findByName('Story route arrows') as import('playcanvas').Entity | null;
      return e?.render?.meshInstances[0]?.mesh?.vertexBuffer?.numVertices ?? 0;
    });
  expect(await arrows()).toBe(0);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('park-tour-0', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
    game.interact();
  });
  await advanceTime(page, 1000);
  await expect(page.locator('#mode')).not.toHaveText('On foot');
  await expect(page.locator('#record')).toContainText('Triceratops Flats');
  await expect(page.locator('#direction')).toBeVisible();
  expect(await arrows()).toBeGreaterThan(0);
  // The arrows start beside the car and point along the route the minimap draws.
  const near = await page.evaluate(() => {
    const { game, app, nav } = (window as unknown as { simulator: Sim & { nav: import('../../src/gameplay/navigation').Navigator } }).simulator;
    const e = app.root.findByName('Story route arrows') as import('playcanvas').Entity;
    const at = game.active;
    const route = nav.route!;
    const off = Math.min(...route.points.map((p) => Math.hypot(p.x - at.x, p.z - at.z)));
    return { off, entity: e.enabled };
  });
  expect(near.entity).toBe(true);
  expect(near.off).toBeLessThan(40);
  // Out of the car, they go.
  await page.keyboard.press('e');
  await advanceTime(page, 500);
  await expect(page.locator('#mode')).toHaveText('On foot');
  expect(await arrows()).toBe(0);
});

test('a pteranodon circles you before it dives, and a shot scares it off', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  await stand(page, 9850, 4600);
  await page.keyboard.press('2');
  await page.keyboard.press('v');
  await advanceTime(page, 300);
  // Nothing else about, and its wait over.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    for (const d of game.dinos!.dinos) if (d.species !== 'ptero') Object.assign(d, { state: 'asleep', timer: 1e9 });
    game.dinos!.quiet.set(game.town().players[0].id, 0);
  });
  for (let i = 0; i < 60 && !(await hunter(page))?.over; i++) await advanceTime(page, 500);
  expect(await hunter(page)).toMatchObject({ state: 'circle', over: true });
  // Take aim and shoot, again if it slips the first.
  const aim = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const d = game.dinos!.dinos.find((d) => d.species === 'ptero' && d.state === 'circle')!;
      const w = game.walker;
      const dx = d.x - w.x,
        dz = d.z - w.z;
      w.yaw = Math.atan2(-dx, -dz);
      game.lookPitch = Math.atan2(d.y + 1 - (w.y + 1.65), Math.hypot(dx, dz));
    });
  for (let i = 0; i < 6 && (await hunter(page))?.state === 'circle'; i++) {
    await aim();
    await advanceTime(page, 80);
    await aim();
    if (i === 0) await page.screenshot({ path: test.info().outputPath('pteranodon.png') });
    await page.mouse.down();
    await advanceTime(page, 80);
    await page.mouse.up();
    await advanceTime(page, 300);
  }
  expect(['flee', 'asleep']).toContain((await hunter(page))?.state);
});

/** Through Blackout to the escape: the tour, the power cut, the generator, the power back on. */
async function toTheEscape(page: Page) {
  await skipDrawing(page);
  await advanceTime(page, 300);
  await stand(page, 9983, 4308.2, Math.PI);
  await press(page);
  const stops = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts.slice(2, 5).map((h) => ({ x: h.x, z: h.z })));
  for (const s of stops) await stand(page, s.x + 4, s.z);
  // Through the power cut.
  for (let s = 0; s < 40 && !/Get to Fort McDowell/.test((await page.locator('#objective').textContent()) ?? ''); s++) await advanceTime(page, 500);
  await expect(page.locator('#objective')).toContainText('Get to Fort McDowell');
  await hush(page);
  await stand(page, 11185, 4994.5, Math.PI);
  const fuel = await page.evaluate(() => {
    const h = (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts[1];
    return { x: h.x - Math.sin(h.yaw) * 2.6 + Math.cos(h.yaw) * 1.4, z: h.z - Math.cos(h.yaw) * 2.6 - Math.sin(h.yaw) * 1.4 };
  });
  await stand(page, fuel.x + 1, fuel.z);
  await press(page);
  await stand(page, 11185, 4994.5, Math.PI);
  await press(page, 6);
  await expect(page.locator('#objective')).toContainText('Drive back to the landing');
  await hush(page);
}

test('the T. rex comes after your car on the escape, and stops at the gate', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await toTheEscape(page);
  // Into the fort garrison's ranger truck, the T. rex awake, and away along the north shore.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('park-ranger-1', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
    game.interact();
    const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
    Object.assign(rex, { state: 'graze', timer: 1, stamina: 900, calm: 30 });
  });
  await advanceTime(page, 500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).not.toBe('foot');
  // East along the north shore, 4 m a step, at the pace of the steps, so it keeps up close behind.
  let step = 0;
  const along = () =>
    page.evaluate((step) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const x = 10050 + step * 4,
        z = 4120;
      game.placeVehicle(x, z, -Math.PI / 2);
      const body = game.current!.physics.body;
      body.velocity = body.forward.scale(13);
      body.wake();
      return game.dinos!.chasing();
    }, step++);
  let chasing: string | null = null;
  while (step < 45 && !chasing) {
    chasing = await along();
    await advanceTime(page, 300);
  }
  expect(chasing).toBe('me');
  // During the first running roar, check the actual rig at the chase
  // position. The normal stride alone only opens the jaw about 15 degrees.
  const opening = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    const rex = game.dinos!.dinos.find(d => d.species === 'rex' && d.state === 'chase')!;
    const actor = app.root.findOne(e => {
      if (e.name !== 'Dinosaur') return false;
      const at = e.getPosition();
      return Math.hypot(at.x - rex.x, at.z - rex.z) < 0.1;
    }) as import('playcanvas').Entity;
    return actor.findByName('jaw')!.getLocalEulerAngles().x;
  });
  expect(opening).toBeLessThan(-30);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('T. rex is behind you');
  await expect(page.locator('#speech')).toContainText(/Footsteps|FLOOR IT|T\. rex/i);
  // Its footfalls stomp and shake the view as it runs after you (specs/45-mesozoic-mountain.md#footfalls).
  // Its footfalls stomp and jolt the view, a heavy jolt each, not a jitter; it roars on your tail.
  type Heard = Sim & { audio: { state: { recent: string[] } }; cameraRig: { shake: { stomp: number } } };
  let stomped = false,
    roared = false,
    shaken = 0;
  for (const end = step + 25; step < end && !(stomped && roared && shaken > 0.02); ) {
    await along();
    await advanceTime(page, 300);
    const now = await page.evaluate(() => {
      const { audio, cameraRig } = (window as unknown as { simulator: Heard }).simulator;
      return { recent: audio.state.recent, jolt: cameraRig.shake.stomp };
    });
    stomped ||= now.recent.includes('dinoStep');
    roared ||= now.recent.includes('dinoRoar');
    shaken = Math.max(shaken, now.jolt);
  }
  expect(stomped).toBe(true);
  expect(roared).toBe(true);
  expect(shaken).toBeGreaterThan(0.02);
  expect(shaken).toBeLessThanOrEqual(1);
  // Through the gate, with it close behind: it stops short outside, stands side on and roars as
  // lightning strikes behind it, then runs off (specs/45-mesozoic-mountain.md#the-chase).
  type Gate = Sim & { park: { storm: { flash: number } }; world: { mesozoic: { gate: { x: number; z: number; yaw: number } } } };
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Gate }).simulator;
    const gate = world.mesozoic.gate;
    const ux = -Math.sin(gate.yaw),
      uz = -Math.cos(gate.yaw);
    // Outside is the side away from the ranger post.
    const k = Math.hypot(gate.x + ux * 30 - 9983, gate.z + uz * 30 - 4310) > Math.hypot(gate.x - ux * 30 - 9983, gate.z - uz * 30 - 4310) ? 1 : -1;
    // Close behind on the road outside, its line run straight to you.
    const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
    Object.assign(rex, { x: gate.x + ux * 30 * k, z: gate.z + uz * 30 * k });
    rex.chase!.trail = [];
    // Driving in through it.
    game.placeVehicle(gate.x - ux * 4 * k, gate.z - uz * 4 * k, Math.atan2(ux * k, uz * k));
    const body = game.current!.physics.body;
    body.velocity = body.forward.scale(8);
    body.wake();
  });
  const rexNow = () =>
    page.evaluate(() => {
      const { game, park } = (window as unknown as { simulator: Gate }).simulator;
      const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
      return { state: rex.state, speed: rex.speed, chasing: game.dinos!.chasing(), flash: park.storm.flash };
    });
  let stood = false,
    lit = false;
  for (let s = 0; s < 40 && !(stood && lit); s++) {
    await advanceTime(page, 100);
    const r = await rexNow();
    if (r.state === 'roar') {
      stood = true;
      expect(r.speed).toBe(0);
      lit ||= r.flash > 0.2;
    }
  }
  expect(stood).toBe(true);
  expect(lit).toBe(true);
  await advanceTime(page, 4000);
  const off = await rexNow();
  expect(off.chasing).toBeNull();
  expect(off.speed).toBeGreaterThan(8);
  // Said once what's being said is done.
  const said = () => page.locator('#speech').textContent();
  for (let s = 0; s < 30 && !/stopping at the gate|lights|never hiking|Magnificent/.test((await said()) ?? ''); s++) await advanceTime(page, 500);
  expect(await said()).toMatch(/stopping at the gate|lights|never hiking|Magnificent/);
  // Then on down to the landing.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.placeVehicle(9990, 4345, 0));
  await advanceTime(page, 1000);
  // The round-up starts once it's gone off out of sight, or after a while anyway.
  const stage = () => page.evaluate(() => (window as unknown as { simulator: { park: { story: { story: { stage: string } } } } }).simulator.park.story.story.stage);
  for (let s = 0; s < 22 && (await stage()) === 'escape'; s++) await advanceTime(page, 1000);
  await expect(page.locator('#objective')).toContainText(/Lure the (T\. rex|raptors) home/);
});

test('on the escape on foot the T. rex runs you down, and a spare tour car waits by each ranger hut', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await toTheEscape(page);
  // A spare by the huts out by the paddocks (specs/45-mesozoic-mountain.md#vehicles).
  const spares = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    return world.mesozoic!.huts.slice(2, 7).map((h) => game.vehicles.some((v) => v.id.startsWith('park-spare') && Math.hypot(v.physics.body.position.x - h.x, v.physics.body.position.z - h.z) < 150));
  });
  expect(spares).toEqual([true, true, true, true, true]);
  // On foot on the north shore, the T. rex awake, running east (specs/45-mesozoic-mountain.md#the-chase).
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, { x: 10050, z: 4120, y: game.world.ground(10050, 4120, 1e4).y, yaw: -Math.PI / 2 });
    const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
    Object.assign(rex, { state: 'graze', timer: 1, stamina: 900, calm: 30 });
  });
  const now = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      return { chasing: game.dinos!.chasing(), mode: game.mode, held: game.grabbed !== null, out: game.knockedOut > 0 || game.health <= 0, speed: game.active.speed };
    });
  await page.keyboard.down('w');
  await page.keyboard.down('Shift');
  let n = await now();
  for (let s = 0; s < 40 && !n.chasing; s++) {
    await advanceTime(page, 300);
    n = await now();
  }
  expect(n.mode).toBe('foot');
  expect(n.chasing).toBe('me');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText("The T. rex is behind you! Don't stop!");
  // Stopping: it catches you in its jaws and bites.
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  let held = false;
  for (let s = 0; s < 40 && !n.out; s++) {
    await advanceTime(page, 300);
    n = await now();
    held ||= n.held;
  }
  expect(held).toBe(true);
  expect(n.out).toBe(true);
});

test('raptors cut you off with the fuel can, and on the escape the T. rex takes a parasaurolophus, then comes to the gate once you have talked it over', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await stand(page, 9983, 4308.2, Math.PI);
  await press(page);
  const stops = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts.slice(2, 5).map((h) => ({ x: h.x, z: h.z })));
  for (const s of stops) await stand(page, s.x + 4, s.z);
  for (let s = 0; s < 40 && !/Get to Fort McDowell/.test((await page.locator('#objective').textContent()) ?? ''); s++) await advanceTime(page, 500);
  await stand(page, 11185, 4994.5, Math.PI);
  const fuel = await page.evaluate(() => {
    const h = (window as unknown as { simulator: Sim }).simulator.world.mesozoic!.huts[1];
    return { x: h.x - Math.sin(h.yaw) * 2.6 + Math.cos(h.yaw) * 1.4, z: h.z - Math.cos(h.yaw) * 2.6 - Math.sin(h.yaw) * 1.4 };
  });
  await stand(page, fuel.x + 1, fuel.z);
  await press(page);
  // Still by the can a few seconds on: two raptors spring out between you and the generator
  // (specs/45-mesozoic-mountain.md#at-the-generator).
  await advanceTime(page, 5000);
  const ahead = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const me = game.active,
      gen = { x: 11185, z: 4996 };
    return game.dinos!.dinos.filter((d) => d.species === 'raptor' && d.state !== 'asleep' && Math.hypot(d.x - me.x, d.z - me.z) < 32 && (d.x - me.x) * (gen.x - me.x) + (d.z - me.z) * (gen.z - me.z) > 0).length;
  });
  expect(ahead).toBe(2);
  await hush(page);
  // By the fort's helicopter, they say flying out in this is madness (specs/45-mesozoic-mountain.md#the-people).
  await stand(page, 11204 + 8, 4971);
  const heard = () => page.locator('#speech').textContent();
  for (let s = 0; s < 40 && !/fly/i.test((await heard()) ?? ''); s++) await advanceTime(page, 500);
  expect(await heard()).toMatch(/fly/i);
  await stand(page, 11185, 4994.5, Math.PI);
  await press(page, 6);
  await expect(page.locator('#objective')).toContainText('Drive back to the landing');
  await hush(page);
  // Into the fort's ranger truck, and on down the road past Parasaur Hollow toward the gate, the T. rex awake.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('park-ranger-1', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
    game.interact();
    const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
    Object.assign(rex, { state: 'graze', timer: 1, stamina: 900, calm: 30 });
    const parasaur = game.dinos!.dinos.find((d) => d.species === 'parasaur')!;
    Object.assign(parasaur, { state: 'graze', timer: 5 });
  });
  await advanceTime(page, 500);
  // The road from above the hollow to the gate, 4 m a step at the pace of the steps.
  const road = [
    [10127, 4648],
    [10117, 4648],
    [10109, 4647],
    [10088, 4639],
    [10066, 4633],
    [10039, 4624],
    [10014, 4610],
    [9998, 4601],
    [9975, 4587],
    [9949, 4565],
    [9939, 4550],
    [9935, 4522],
    [9928, 4499],
    [9928, 4479],
    [9931, 4465],
    [9934, 4450],
  ];
  let step = 0;
  const drive = () =>
    page.evaluate(
      ([step, road]) => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        let d = step * 4;
        for (let i = 1; i < road.length; i++) {
          const [ax, az] = road[i - 1],
            [bx, bz] = road[i];
          const l = Math.hypot(bx - ax, bz - az);
          if (d > l && i < road.length - 1) {
            d -= l;
            continue;
          }
          const t = Math.min(1, d / l);
          game.placeVehicle(ax + (bx - ax) * t, az + (bz - az) * t, Math.atan2(-(bx - ax), -(bz - az)));
          break;
        }
        const body = game.current!.physics.body;
        body.velocity = body.forward.scale(13);
        body.wake();
        return (window as unknown as { simulator: { park: { get(k: string): unknown } } }).simulator.park.get('bo:chase') as number;
      },
      [step++, road] as const,
    );
  let chase = 0;
  while (step < 60 && chase !== 6) {
    chase = await drive();
    await advanceTime(page, 300);
  }
  expect(chase).toBe(6);
  await expect(page.locator('#speech')).toContainText(/parasaur|Better it than us|look back/i);
  // It catches it and brings it down, then feeds; in a pool of blood (gore is on).
  type Kill = Sim & { park: { killPool: { enabled: boolean } } };
  const kill = () =>
    page.evaluate(() => {
      const { game, park } = (window as unknown as { simulator: Kill }).simulator;
      const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
      const down = game.dinos!.dinos.find((d) => d.species === 'parasaur' && d.state === 'asleep' && Math.hypot(d.x - rex.x, d.z - rex.z) < 15);
      return { rex: rex.state, down: !!down, pool: park.killPool.enabled };
    });
  for (let s = 0; s < 20 && !(await kill()).pool; s++) {
    await drive();
    await advanceTime(page, 300);
  }
  expect(await kill()).toEqual({ rex: 'eat', down: true, pool: true });
  // At the landing they talk it over; then it comes to the gate, stops short, roars in a flash, and runs off.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.placeVehicle(9990, 4345, 0));
  await advanceTime(page, 1000);
  const said = () => page.locator('#speech').textContent();
  for (let s = 0; s < 20 && !/meal|eating/.test((await said()) ?? ''); s++) await advanceTime(page, 500);
  expect(await said()).toMatch(/meal|eating/);
  type Gate = Sim & { park: { storm: { flash: number }; get(k: string): unknown } };
  const gateNow = () =>
    page.evaluate(() => {
      const { game, park } = (window as unknown as { simulator: Gate }).simulator;
      const rex = game.dinos!.dinos.find((d) => d.species === 'rex')!;
      return { chase: park.get('bo:chase') as number, state: rex.state, flash: park.storm.flash };
    });
  for (let s = 0; s < 40 && (await gateNow()).chase === 6; s++) await advanceTime(page, 500);
  expect((await gateNow()).chase).toBe(5);
  let stood = false,
    lit = false;
  for (let s = 0; s < 80 && !(stood && lit); s++) {
    await advanceTime(page, 100);
    const g = await gateNow();
    if (g.state === 'roar') {
      stood = true;
      lit ||= g.flash > 0.2;
    }
  }
  expect(stood && lit).toBe(true);
  for (let s = 0; s < 20 && !/gate|lights/i.test((await said()) ?? ''); s++) await advanceTime(page, 300);
  expect(await said()).toMatch(/gate|lights/i);
});

test('Bald Hill: wild dinosaurs on the island, the T. rex among them, an off-roader to take, and no fast travel there', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // A surprise: not in the fast-travel menu.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Bald Hill/ })).toHaveCount(0);
  await captureMouse(page, 'Resume');
  expect(await count(page, 'Dinosaur')).toBe(0);

  // Ashore across the water from Phoenix Landing, by its off-roader, and in.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bald-hill-landing', -1);
    game.travel({ x: door.x, z: door.z, yaw: 0 });
  });
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bald-hill-landing', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: game.world.ground(door.x, door.z, door.y + 2).y });
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await read(page)).toMatchObject({ mode: 'bald-hill-landing', model: 'offroad' });

  // Up near the summit, 60 m from the T. rex: the herd is drawn, and it's awake.
  const rex = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const herd = game.baldHill!;
    const rex = herd.dinos.find((d) => d.species === 'rex')!;
    Object.assign(rex, { state: 'graze', timer: 1e9, speed: 0 });
    game.placeVehicle(rex.x + 60, rex.z, Math.PI / 2);
    return { id: rex.id, x: rex.x, z: rex.z };
  });
  await advanceTime(page, 1500);
  expect(await count(page, 'Dinosaur')).toBeGreaterThan(0);
  const near = await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const herd = game.baldHill!;
    const rex = herd.dinos.find((d) => d.id === id)!;
    return { gap: Math.hypot(rex.x - game.active.x, rex.z - game.active.z), park: game.dinos!.dinos.some((d) => d.id === id) };
  }, rex.id);
  expect(near.gap).toBeLessThan(120);
  expect(near.park).toBe(false);
});

test('Bald Hill: nobody about, no townspeople or town cars on the island even with you there', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bald-hill-landing', -1);
    game.travel({ x: door.x, z: door.z, yaw: 0 });
  });
  await advanceTime(page, 3000);
  const town = await page.evaluate(() => {
    const { traffic } = (window as unknown as { simulator: { traffic: import('../../src/gameplay/traffic').Traffic } }).simulator;
    const on = (q: { x: number; z: number }) => Math.hypot(q.x + 2880, q.z + 6800) < 950;
    const { cars, people } = traffic;
    return { all: cars.length + people.length, onIsland: [...cars, ...people].filter(on).length };
  });
  expect(town.all).toBeGreaterThan(0);
  expect(town.onIsland).toBe(0);
});

test('Bald Hill: a hungry T. rex runs down a parasaurolophus and feeds at it', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Watching from a rise 80 m off, still, out of its notice; everyone else asleep.
  const ids = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const herd = game.baldHill!;
    const rex = herd.dinos.find((d) => d.species === 'rex')!;
    const prey = herd.dinos.find((d) => d.species === 'parasaur')!;
    for (const d of herd.dinos) if (d !== rex && d !== prey) Object.assign(d, { state: 'asleep', timer: 1e9 });
    const at = (d: typeof rex, x: number, z: number) => Object.assign(d, { x, z, y: game.world.ground(x, z, 1e4).y, state: 'graze', timer: 30, speed: 0, calm: 0 });
    at(rex, -2840, -6780);
    at(prey, -2790, -6780);
    herd.wild!.hunger.set(`rex:${rex.id}`, 0);
    game.travel({ x: -2840, z: -6700, yaw: 0 });
    return { rex: rex.id, prey: prey.id };
  });
  let seen = { fed: false, down: false };
  for (let k = 0; k < 12 && !seen.fed; k++) {
    await advanceTime(page, 5000);
    seen = await page.evaluate(({ rex, prey }) => {
      const herd = (window as unknown as { simulator: Sim }).simulator.game.baldHill!;
      const r = herd.dinos.find((d) => d.id === rex)!;
      const p = herd.dinos.find((d) => d.id === prey)!;
      return { fed: r.state === 'eat', down: p.state === 'asleep' };
    }, ids);
  }
  expect(seen).toEqual({ fed: true, down: true });
  expect(await count(page, 'Dinosaur')).toBeGreaterThan(0);
});

test('a young brachiosaur keeps walking as its stride counter wraps', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await atPaddock(page);
  const sample = (reset: boolean) => page.evaluate((reset) => {
    const { game, app, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = game.dinos!.dinos.find((q) => q.young && q.species === 'brachio')!;
    if (reset) {
      const { x, z } = world.mesozoic!.paddocks[0];
      Object.assign(d, { x: x + 20, z, yaw: 0, state: 'walk', timer: 10, target: { x: x + 20, z: z - 20 }, distance: 8 * 3.6 - 0.14 });
    }
    const calf = app.root.find((e) => e.name === 'Dinosaur' && e.getLocalScale().x < 1)[0];
    return { distance: d.distance, angle: calf.findByName('blu')!.getLocalEulerAngles().x };
  }, reset);
  await sample(true);
  await advanceTime(page, 32);
  const before = await sample(false);
  await advanceTime(page, 64);
  const after = await sample(false);
  expect(before.distance).toBeGreaterThan(28);
  expect(after.distance).toBeLessThan(0.3);
  expect(Math.abs(after.angle - before.angle)).toBeLessThan(6);
});
