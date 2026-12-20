import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, jumpTo, look, startPlaying, state, skipDrawing, drawNow, until } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sky = { lightsOn: boolean; daylight: number; sunElevation: number };
const skyNow = (page: Page) => page.evaluate(() => (window as unknown as { simulator: { sky: () => Sky } }).simulator.sky());

/** Picks a setting beside Resume and plays on. */
async function choose(page: Page, label: string, value: string) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  // The season, time of day and weather are all beside Resume (specs/41-menus.md#next-to-play).
  if (label === 'Season') await page.getByRole('radiogroup', { name: 'Season' }).getByText(new RegExp(value, 'i')).click();
  else await page.getByLabel(label).selectOption(value);
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);
}

test('winter brings an earlier sunset and a low noon sun, and summer brings them back', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await choose(page, 'Time of day', 'sunset');
  await expect(page.locator('#location')).toContainText('7:45 pm');

  await choose(page, 'Season', 'winter');
  await expect(page.locator('#location')).toContainText('4:40 pm');
  let sky = await skyNow(page);
  expect(sky.lightsOn).toBe(true);
  expect(sky.daylight).toBeGreaterThan(0.5);

  await choose(page, 'Time of day', 'noon');
  sky = await skyNow(page);
  expect((sky.sunElevation * 180) / Math.PI).toBeLessThan(30);

  await choose(page, 'Season', 'summer');
  sky = await skyNow(page);
  expect((sky.sunElevation * 180) / Math.PI).toBeGreaterThan(55);
  // The choice is remembered.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anything-simulator:settings') ?? '{}').season)).toBe('summer');
});

test('winter covers the hills in snow, names its weather, and summer melts it', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  // The snow's shaders compile (one that doesn't only logs an error and draws nothing). Their
  // text is the same at every level, which only sets uniforms, so Low checks High's too.
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)/i.test(m.text())) shaderErrors.push(m.text());
  });
  await startPlaying(page, browserName);
  const snow = () => page.evaluate(() => (window as unknown as { simulator: { world: { snow: number } } }).simulator.world.snow);
  expect(await snow()).toBe(0);
  await choose(page, 'Season', 'winter');
  // The town's snow lies 25–90 cm deep at its deepest.
  expect(await snow()).toBeGreaterThanOrEqual(25);
  expect(await snow()).toBeLessThanOrEqual(90);
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Weather').locator('option')).toHaveText(['Changing', 'Sunny', 'Foggy', 'Snowy', 'Stormy', 'Thundersnow']);
  await page.getByLabel('Weather').selectOption('windy');
  await page.getByRole('button', { name: /Resume/ }).click();
  await advanceTime(page, 400);
  const falling = await page.evaluate(() => {
    const { weather } = (window as unknown as { simulator: { weather: { kind: string; falls: string } } }).simulator;
    return { kind: weather.kind, falls: weather.falls };
  });
  expect(falling).toMatchObject({ kind: 'snowy', falls: 'snow' });
  // Winter's frames above were drawn, so its shaders have compiled; the waits below needn't draw.
  await skipDrawing(page);
  // Snow settles on vehicles once it has snowed for 30 s, and a sunny sky melts it (specs/48-seasons.md#snow-on-vehicles).
  const onVehicles = () => page.evaluate(() => (window as unknown as { simulator: { app: { graphicsDevice: { scope: { resolve(n: string): { value: Float32Array } } } } } }).simulator.app.graphicsDevice.scope.resolve('uSnow').value[3]);
  expect(await onVehicles()).toBe(0);
  await advanceTime(page, 45_000);
  expect(await onVehicles()).toBeGreaterThan(0.5);
  const covered = await onVehicles();
  await page.keyboard.press('Escape');
  await page.getByLabel('Weather').selectOption({ label: 'Sunny' });
  await page.getByRole('button', { name: /Resume/ }).click();
  await advanceTime(page, 10_000);
  expect(await onVehicles()).toBeLessThan(covered - 0.05);
  await choose(page, 'Season', 'summer');
  expect(await snow()).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Weather').locator('option')).toHaveText(['Changing', 'Clear', 'Foggy', 'Windy', 'Stormy', 'Thunderstorm']);
  expect(shaderErrors).toEqual([]);
});

type Skater = {
  game: {
    walker: { x: number; z: number; yaw: number; slide?: { vx: number; vz: number } | null };
    gear: { kind: string } | null;
    gearRacks: { x: number; z: number; yaw: number }[];
    surface: string;
  };
};
const skater = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Skater }).simulator;
    const v = game.walker.slide;
    return { gear: game.gear?.kind ?? null, surface: game.surface, speed: v ? Math.hypot(v.vx, v.vz) : 0 };
  });

test('in winter you take skates at Bayfront Park and skate out on the frozen bay', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  // The Activities tab's row takes you to the rack.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  await expect(panel.getByRole('listitem').filter({ hasText: 'Ice skating · Bayfront Park' })).toBeVisible();
  await panel.getByRole('button', { name: 'Go: Ice skating · Bayfront Park' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 600);
  // E puts them on (the prompt may be showing a discovery first).
  expect(await page.evaluate(() => (window as unknown as { simulator: { game: { eAction(): { kind: string; on?: boolean } | null } } }).simulator.game.eAction())).toMatchObject({ kind: 'gear', on: true });
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await skater(page)).gear).toBe('skates');
  // Turn round to the water (the rack faces it) and stride out onto the ice.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Skater }).simulator;
    game.walker.yaw = game.gearRacks[0].yaw + Math.PI;
  });
  await page.keyboard.down('w');
  for (let i = 0; i < 60 && (await skater(page)).surface !== 'ice'; i++) await advanceTime(page, 100);
  await advanceTime(page, 2500);
  await page.keyboard.up('w');
  const out = await skater(page);
  expect(out.surface).toBe('ice');
  expect(out.speed).toBeGreaterThan(3);
});

type Winter = {
  santa: { progress: { step: string }; spots: { x: number; z: number }[]; groupOf: number[]; herd: Map<number, unknown> };
  world: { ground(x: number, z: number, y: number): { y: number } };
  plowed: { cells: Map<number, unknown> };
  clock: { setting: string; time: number; hour: number };
  app: { root: { findByName(n: string): { enabled: boolean } | null } };
  game: {
    walker: { x: number; z: number; yaw: number };
    vehicles: { id: string; model: string; physics: { body: { position: { x: number; z: number } } } }[];
    entryPoint(id: string, side: number): { x: number; y: number; z: number };
    mode: string;
  };
};

test("in winter the Depot's fir lights up at dusk, Juniper starts Santa's rescue and the night falls and holds, a group of reindeer follows you, and the plow clears the road", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  // The Depot's fir: standing, its lights off by day and on at dusk.
  const lights = () => page.evaluate(() => (window as unknown as { simulator: Winter }).simulator.app.root.findByName("Mill Valley's tree lights")?.enabled ?? null);
  await choose(page, 'Time of day', 'noon');
  expect(await lights()).toBe(false);
  await choose(page, 'Time of day', 'sunset');
  expect(await lights()).toBe(true);
  await choose(page, 'Time of day', 'noon');
  // Juniper, from the Stories tab; the delivery round's on Activities.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  // The delivery round waits for the rescue: its row says so, with no Go.
  const presents = page.getByRole('tabpanel', { name: 'Activities' }).getByRole('listitem').filter({ hasText: 'Presents: Mill Valley' });
  await expect(presents).toContainText("After Santa's rescue");
  await expect(presents.getByRole('button')).toBeHidden();
  await page.getByRole('tab', { name: 'Stories' }).click();
  await page.getByRole('tabpanel', { name: 'Stories' }).getByRole('button', { name: "Go: Santa's rescue · Juniper" }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Winter }).simulator.santa.progress.step)).toBe('santa');
  await expect(page.locator('#objective')).toContainText('Santa');
  // The night falls over 10 s and holds, though the Time of day says noon.
  await advanceTime(page, 12_000);
  const hour = () => page.evaluate(() => (window as unknown as { simulator: Winter }).simulator.clock.hour);
  expect(await hour()).toBeGreaterThan(21);
  await advanceTime(page, 5000);
  expect(await hour()).toBeGreaterThan(21);
  // Santa dug out, a group of reindeer close by: E by one, and the whole group follows.
  const group = await page.evaluate(() => {
    const { world, game, santa } = (window as unknown as { simulator: Winter }).simulator;
    santa.progress.step = 'reindeer';
    const d = santa.spots[0];
    Object.assign(game.walker, { x: d.x + 1, z: d.z, y: world.ground(d.x + 1, d.z, 1e4).y, vy: 0 });
    return santa.groupOf.filter((g) => g === santa.groupOf[0]).length;
  });
  expect(group).toBeGreaterThan(1);
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Winter }).simulator.santa.herd.size)).toBe(group);

  // The plow: in at its door, then a few seconds down the road clears cells.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Winter }).simulator;
    Object.assign(game.walker, game.entryPoint('plow', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Winter }).simulator.game.mode)).toBe('plow');
  await page.keyboard.down('w');
  await advanceTime(page, 8000);
  await page.keyboard.up('w');
  expect(await page.evaluate(() => (window as unknown as { simulator: Winter }).simulator.plowed.cells.size)).toBeGreaterThan(8);
});

test("Santa's round: he sends you up over Mill Valley at night, and after it you land, he drops you off and flies away, and the sun comes up", async ({ page, browserName }) => {
  test.setTimeout(420_000);
  type Round = {
    santa: { progress: { step: string; rounds: number }; away: boolean; home(): { x: number; z: number } };
    santaRound(): { time: number; limit: number; targets: unknown[] } | null;
    santaFarewell(): { phase: string; sleigh: { x: number; y: number; z: number } | null } | null;
    clock: { hour: number };
    world: { ground(x: number, z: number, y: number): { y: number } };
    game: {
      walker: object;
      mode: string;
      vehicles: { id: string }[];
      entryPoint(id: string, side: number): { x: number; y: number; z: number };
      extraAction: (() => { label: string; run(): void } | null) | null;
    };
  };
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  await choose(page, 'Time of day', 'noon');
  await page.keyboard.press('Escape');
  await captureMouse(page, 'Resume');
  // The sleigh's fixed: Santa offers the round by his sleigh.
  const label = await page.evaluate(() => {
    const { santa, game, world } = (window as unknown as { simulator: Round }).simulator;
    santa.progress.step = 'ready';
    const c = santa.home();
    Object.assign(game.walker, { x: c.x + 3.5, z: c.z + 2, y: world.ground(c.x + 3.5, c.z + 2, 1e4).y, vy: 0 });
    return game.extraAction?.()?.label ?? null;
  });
  expect(label).toBe('Deliver presents with Santa: Mill Valley');
  await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.game.extraAction!()!.run());
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('goal 180');
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.santaRound()!.targets.length)).toBeGreaterThan(360);
  // Santa says where to deliver, then how (specs/48-seasons.md#the-delivery-challenge).
  const notice = () => page.evaluate(() => (window as unknown as { simulator: { game: { notice: string } } }).simulator.game.notice);
  expect(await notice()).toContain('gold ring on your map');
  // Out on the mountain at the start: the way down to town, and no warning.
  await expect(page.locator('#objective')).toContainText('fly down to town');
  // The second line is due ten seconds into the round. The round can lag behind the browser clock.
  await until(page, () => (window as unknown as { simulator: Round }).simulator.santaRound()!.time >= 10, 15);
  expect(await notice()).toContain('lands on a lit house or right beside it counts');
  expect(await notice()).toContain('180 houses in 5 minutes');
  // The big map shows the houses as red dots, gold once reached.
  const dots = async () => {
    await page.keyboard.press('Tab');
    await expect(page.locator('#bigmap')).toBeVisible();
    await advanceTime(page, 100);
    const counts = await page.evaluate(() => {
      const c = document.getElementById('bigmap') as HTMLCanvasElement;
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let red = 0,
        gold = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 235 && d[i + 1] > 60 && d[i + 1] < 95 && d[i + 2] > 45 && d[i + 2] < 80) red++;
        if (d[i] > 240 && d[i + 1] > 195 && d[i + 1] < 225 && d[i + 2] > 55 && d[i + 2] < 100) gold++;
      }
      return { red, gold };
    });
    await page.keyboard.press('Tab');
    await expect(page.locator('#bigmap')).toBeHidden();
    return counts;
  };
  const waiting = await dots();
  expect(waiting.red).toBeGreaterThan(100);
  await page.evaluate(() => {
    const r = (window as unknown as { simulator: { santaRound(): { reached: boolean[] } } }).simulator.santaRound()!;
    r.reached.fill(true, 0, Math.floor(r.reached.length / 2));
  });
  const half = await dots();
  expect(half.red).toBeLessThan(waiting.red * 0.7);
  expect(half.gold).toBeGreaterThan(waiting.gold + 40);
  // In town, then well past the ring: Santa turns you back, and the objective points the way.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Round }).simulator;
    Object.assign(game.walker, { x: 0, z: 100, y: world.ground(0, 100, 1e4).y, vy: 0 });
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).not.toContainText('to town');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Round }).simulator;
    Object.assign(game.walker, { x: -1500, z: 300, y: world.ground(-1500, 300, 1e4).y, vy: 0 });
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('turn back to town');
  expect(await notice()).toContain('right out of town');
  // Aboard; the round runs out with the sleigh standing still on the snow.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Round }).simulator;
    const door = game.entryPoint('sleigh', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: world.ground(door.x, door.z, door.y + 1).y, vy: 0 });
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.game.mode)).toBe('sleigh');
  await page.evaluate(() => {
    const r = (window as unknown as { simulator: Round }).simulator.santaRound()!;
    r.time = r.limit - 0.2;
  });
  await advanceTime(page, 500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.santa.progress.rounds)).toBe(1);
  // Landed and still: you're set down, and off he goes with the sleigh.
  await advanceTime(page, 2000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.game.mode)).toBe('foot');
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.game.vehicles.some((e) => e.id === 'sleigh'))).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.santaFarewell()?.phase)).toBe('leaving');
  await advanceTime(page, 15_000);
  const flying = await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.santaFarewell()?.sleigh ?? null);
  expect(flying).not.toBeNull();
  // The night fell though it's noon, and holds while he flies off.
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.clock.hour)).toBeGreaterThan(21);
  // Gone, and the night gives way to dawn. You're far from Pantoll, so he's back there already, his sleigh parked.
  await advanceTime(page, 10_500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.santaFarewell())).toBeNull();
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.santa.away)).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.game.vehicles.some((e) => e.id === 'sleigh'))).toBe(true);
  await advanceTime(page, 11_000);
  const hour = await page.evaluate(() => (window as unknown as { simulator: Round }).simulator.clock.hour);
  expect(hour).toBeGreaterThan(4.5);
  expect(hour).toBeLessThan(12.5);
});

test('a plow run is in a snowstorm: the streets lie deep in powder, the blade clears them, and the directions follow the route', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  await page.evaluate(() => {
    const { world, game, santa } = (window as unknown as { simulator: Third }).simulator;
    const h = santa.places.hal;
    Object.assign(game.walker, { x: h.x + 1, z: h.z, y: world.ground(h.x + 1, h.z, 1e4).y, vy: 0 });
  });
  await advanceTime(page, 200);
  expect(
    await page.evaluate(() => {
      const a = (window as unknown as { simulator: Third }).simulator.game.extraAction?.();
      if (a?.label === 'Talk to Hal') a.run();
      return a?.label ?? null;
    }),
  ).toBe('Talk to Hal');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('get in the plow');
  // A run is always in a snowstorm (specs/48-seasons.md#the-snowplow): it comes in over 8 s, and every street lies deep in fresh powder, downtown too.
  await advanceTime(page, 9000);
  const storm = await page.evaluate(() => {
    const { weather, world, game } = (window as unknown as { simulator: Third }).simulator;
    const at = game.vehicles.find((e) => e.model === 'plow')!.physics!.body.position;
    return { storm: weather.plowStorm, kind: weather.kind, road: world.snowAt?.(at.x, at.z, 'pavement') ?? null };
  });
  expect(storm.storm).toBe(1);
  expect(storm.kind).toBe('snowy');
  expect(storm.road?.condition).toBe('powder');
  expect(storm.road!.depth).toBeGreaterThanOrEqual(0.12);
  // In the plow and driving: the blade leaves the road clear behind it, and the directions lead on.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Third }).simulator;
    Object.assign(game.walker, game.entryPoint('plow', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Third }).simulator.game.mode)).toBe('plow');
  await page.keyboard.down('w');
  await advanceTime(page, 6000);
  await page.keyboard.up('w');
  const cleared = await page.evaluate(() => {
    const { plowed, world } = (window as unknown as { simulator: Third }).simulator;
    let onRoad = 0,
      clear = 0;
    for (const k of plowed.cells.keys()) {
      const i = Math.round(k / 100003),
        x = i * 5,
        z = (k - i * 100003) * 5;
      if (!world.roadAt(x, z)) continue;
      onRoad++;
      if (world.snowAt?.(x, z, 'pavement') === null) clear++;
    }
    return { onRoad, clear };
  });
  expect(cleared.onRoad).toBeGreaterThan(4);
  expect(cleared.clear).toBe(cleared.onRoad);
  await expect(page.locator('#direction')).toBeVisible();
  await expect(page.locator('#objective')).toContainText(/follow the arrows|drive to the route|spots left/);
});

type Skier = {
  world: { launches: { x: number; z: number; yaw: number }[]; ground(x: number, z: number, y: number): { y: number } };
  audio: { winterLoaded: boolean };
  traffic: { benches: { stand?: boolean; carol?: boolean }[] };
  hero: () => { look: { boots?: string } };
  game: {
    walker: { x: number; y: number; z: number; vy: number; yaw: number; stance: { gear: string; turn: number } | null };
    gearRacks: { kind: string; x: number; z: number }[];
    gear: { kind: string } | null;
    snowshoes: boolean;
    eAction(): { kind: string } | null;
  };
};

test("on skis from Gardner Lookout you steer down the snow with poles in hand, winter's sounds load, crowds have their places, and snowshoes come from the creator", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  // Winter's recordings load once winter comes (specs/48-seasons.md#sound).
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.audio.winterLoaded), { timeout: 60_000 }).toBe(true);
  // The festive trees' crowd spots, carolers among them.
  const spots = await page.evaluate(() => {
    const { traffic } = (window as unknown as { simulator: Skier }).simulator;
    return { stand: traffic.benches.filter((b) => b.stand).length, carol: traffic.benches.filter((b) => b.carol).length };
  });
  expect(spots.stand).toBeGreaterThanOrEqual(20);
  expect(spots.carol).toBe(2);

  // By the west launch's ski rack, beside Wren: E takes the skis.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Skier }).simulator;
    const l = world.launches[1];
    const rack = game.gearRacks.filter((r) => r.kind === 'skis').sort((a, b) => Math.hypot(a.x - l.x, a.z - l.z) - Math.hypot(b.x - l.x, b.z - l.z))[0];
    Object.assign(game.walker, { x: rack.x + 1, z: rack.z, y: world.ground(rack.x + 1, rack.z, 1e4).y, vy: 0 });
  });
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.eAction()?.kind)).toBe('gear');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.gear?.kind)).toBe('skis');
  // Down the launch's slope, then D carves right.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Skier }).simulator;
    const l = world.launches[1];
    Object.assign(game.walker, { x: l.x, z: l.z, y: world.ground(l.x, l.z, 1e4).y, vy: 0, yaw: l.yaw });
  });
  await advanceTime(page, 2500);
  const yaw = await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.walker.yaw);
  await page.keyboard.down('d');
  await advanceTime(page, 600);
  const carving = await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.walker.stance);
  await page.keyboard.up('d');
  expect(carving).toMatchObject({ gear: 'skis', turn: 1 });
  expect(await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.walker.yaw)).toBeLessThan(yaw - 0.5);
  await expect(page.locator('#speed')).toHaveText(/Skiing|Schussing|Carving|Snowplow|On skis/);
  // The skis and poles are drawn on you.
  expect(await page.evaluate(() => (window as unknown as { simulator: { app: { root: { findByName(n: string): unknown } } } }).simulator.app.root.findByName('Ski pole') !== null)).toBe(true);
  // G takes them off and sets them down on the snow; E puts them back on.
  await expect(page.locator('#keys')).toContainText('G take the skis off');
  await page.keyboard.press('g');
  await advanceTime(page, 200);
  const down = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Skier & { app: { root: { findByName(n: string): unknown } } } }).simulator;
    return { gear: game.gear, drawn: app.root.findByName('Set-down skis') !== null };
  });
  expect(down).toEqual({ gear: null, drawn: true });
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.gear?.kind)).toBe('skis');

  // Snowshoes from the creator's Boots: Shoes, Army boots, Snowshoes.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'You' }).click();
  await page.getByRole('button', { name: 'Character' }).click();
  await expect(page.locator('#creator')).toBeVisible();
  await page.locator('#creator-categories').getByText('Gear').click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next boots' }).click();
  await expect(page.locator('#creator')).toContainText('Snowshoes');
  expect(await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.hero().look.boots)).toBe('snowshoes');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Resume/ }).click();
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Skier }).simulator.game.snowshoes)).toBe(true);
});

type Third = {
  world: {
    streams: { x: number; z: number }[][];
    terrain: { heightAt(x: number, z: number): number };
    roadAt(x: number, z: number): unknown;
    buildingNear(x: number, z: number, m: number): unknown;
    ground(x: number, z: number, y: number): { y: number };
    snowAt?: (x: number, z: number, surface: string) => { condition: string; depth: number } | null;
  };
  app: { root: { findByName(n: string): { enabled: boolean } | null; find(f: (e: { name: string }) => boolean): { name: string; getLocalEulerAngles(): { x: number } }[] } };
  santa: { places: { hal: { x: number; z: number } }; progress: { step: string } };
  weather: { plowStorm: number; kind: string; snow: number };
  plowed: { cells: Map<number, unknown> };
  game: {
    mode: string;
    walker: { x: number; y: number; z: number; vy: number; slide: unknown };
    snow: { condition: string } | null;
    extraAction?: () => { label: string; run(): void } | null;
    entryPoint(id: string, side: number): { x: number; y: number; z: number };
    vehicles: { id: string; model?: string; physics?: { body: { position: { x: number; z: number } } } }[];
  };
};

test("winter's third pass: ice on the creeks underfoot, Hal by the plow, arrows down his route, grooves down the ski runs, and Santa's team galloping", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  // A creek up in the hills, off the roads: standing on it, you're on ice and slipping.
  await page.evaluate(() => {
    const { world, game } = (window as unknown as { simulator: Third }).simulator;
    for (const s of world.streams)
      for (const p of s) {
        const h = world.terrain.heightAt(p.x, p.z);
        if (h < 80 || h > 400 || world.roadAt(p.x, p.z) || world.buildingNear(p.x, p.z, 10)) continue;
        Object.assign(game.walker, { x: p.x, z: p.z, y: world.ground(p.x, p.z, 1e4).y, vy: 0 });
        return;
      }
  });
  await advanceTime(page, 300);
  const underfoot = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Third }).simulator;
    return { condition: game.snow?.condition ?? null, sliding: game.walker.slide != null };
  });
  expect(underfoot).toEqual({ condition: 'ice', sliding: true });

  // Hal starts a plow route: orange arrows lie down its streets.
  await page.evaluate(() => {
    const { world, game, santa } = (window as unknown as { simulator: Third }).simulator;
    const h = santa.places.hal;
    Object.assign(game.walker, { x: h.x + 1, z: h.z, y: world.ground(h.x + 1, h.z, 1e4).y, vy: 0 });
  });
  await advanceTime(page, 200);
  const hal = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Third }).simulator;
    const a = game.extraAction?.();
    if (a?.label === 'Talk to Hal') a.run();
    return a?.label ?? null;
  });
  expect(hal).toBe('Talk to Hal');
  // He stands right by the plow, where you'll find it.
  const plowOff = await page.evaluate(() => {
    const { game, santa } = (window as unknown as { simulator: Third }).simulator;
    const door = game.entryPoint('plow', -1);
    return Math.hypot(door.x - santa.places.hal.x, door.z - santa.places.hal.z);
  });
  expect(plowOff).toBeLessThan(14);
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Third }).simulator.app.root.findByName('Plow route arrows')?.enabled ?? null)).toBe(true);
  await expect(page.locator('#objective')).toContainText('cleared');
  await expect(page.locator('#objective')).toContainText('get in the plow');
  // Birch's runs are pressed into the snow.
  expect(await page.evaluate(() => (window as unknown as { simulator: Third }).simulator.app.root.find((e) => e.name === 'Ski run groove').length)).toBeGreaterThanOrEqual(2);
  // And the woods are thinned down them, so you can see ahead: no bush within 16 m of the West Run's line, and fewer trees by it than in summer.
  const byRun = () =>
    page.evaluate(() => {
      type Glade = { skiRuns: () => { id: string; points: { x: number; z: number }[] }[] | null; forest: { within(a: number, b: number, c: number, d: number): Iterable<{ x: number; z: number; kind: string }> } };
      const { skiRuns, forest } = (window as unknown as { simulator: Glade }).simulator;
      const run = skiRuns()!.find((r) => r.id === 'westRun')!;
      const seen = new Map<string, string>();
      for (const p of run.points) for (const t of forest.within(p.x - 16, p.z - 16, p.x + 16, p.z + 16)) if (Math.hypot(t.x - p.x, t.z - p.z) < 16) seen.set(`${t.x},${t.z}`, t.kind);
      return { trees: seen.size, bushes: [...seen.values()].filter((k) => k === 'bush').length };
    });
  const thinned = await byRun();
  expect(thinned.bushes).toBe(0);
  // The Cascade Run goes all the way down Cascade Creek to Cascade Park, on snow deep enough to ski at its foot.
  const cascade = await page.evaluate(() => {
    type Run = { skiRuns: () => { id: string; length: number; points: { x: number; z: number }[] }[] | null; world: { snowAt?: (x: number, z: number, s: string) => { depth: number } | null } };
    const { skiRuns, world } = (window as unknown as { simulator: Run }).simulator;
    const run = skiRuns()!.find((r) => r.id === 'cascade')!;
    const foot = run.points[run.points.length - 3];
    return { length: run.length, end: run.points[run.points.length - 1], snow: world.snowAt?.(foot.x, foot.z, 'grass')?.depth ?? 0 };
  });
  expect(cascade.length).toBeGreaterThan(2000);
  expect(Math.hypot(cascade.end.x + 1489, cascade.end.z + 724)).toBeLessThan(20);
  expect(cascade.snow).toBeGreaterThanOrEqual(0.05);

  // The sleigh, ready: aboard and off across the snow, its team's legs swing as they gallop.
  await page.evaluate(() => {
    (window as unknown as { simulator: Third }).simulator.santa.progress.step = 'ready';
  });
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Third }).simulator;
    const door = game.entryPoint('sleigh', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: world.ground(door.x, door.z, door.y + 1).y, vy: 0 });
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Third }).simulator.game.mode)).toBe('sleigh');
  const legs = () => page.evaluate(() => (window as unknown as { simulator: Third }).simulator.app.root.find((e) => e.name === 'Reindeer leg').map((e) => e.getLocalEulerAngles().x));
  await page.keyboard.down('w');
  await advanceTime(page, 3000);
  const a = await legs();
  await advanceTime(page, 150);
  const b = await legs();
  await page.keyboard.up('w');
  expect(a.length).toBeGreaterThanOrEqual(32);
  expect(a.some((x, i) => Math.abs(x - b[i]) > 3)).toBe(true);

  // In summer the woods by the runs grow back.
  await choose(page, 'Season', 'summer');
  const grown = await byRun();
  expect(grown.bushes + grown.trees).toBeGreaterThan(thinned.trees * 2);
});

test("winter parks a reindeer sleigh in the Iskra's place at the airfield, free to fly and fling presents from, and summer brings the Iskra back", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  type Airfield = { game: { vehicles: { id: string }[]; plane: { airborne: boolean } | null } };
  const ids = () => page.evaluate(() => (window as unknown as { simulator: Airfield }).simulator.game.vehicles.map((e) => e.id));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'winter');
  expect(await ids()).not.toContain('jet');
  expect(await ids()).toContain('jet-2');
  expect(await ids()).toContain('airfield-sleigh');
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  // The jump lands clear of the Iskra's spot, where the sleigh is: walk up to its door.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: { game: { walker: object; entryPoint(id: string, side: number): { x: number; y: number; z: number } }; world: { ground(x: number, z: number, y: number): { y: number } } } }).simulator;
    const door = game.entryPoint('airfield-sleigh', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: world.ground(door.x, door.z, door.y + 1).y, vy: 0 });
  });
  await advanceTime(page, 240);
  await expect(page.locator('#prompt')).toContainText("Santa's sleigh");
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText("Santa's sleigh");
  // Full speed ahead, toward the runway, and up off the snow.
  const start = await state(page);
  await look(page, 0, 40);
  await page.keyboard.down('w');
  for (let i = 0; i < 40 && !(await page.evaluate(() => (window as unknown as { simulator: Airfield }).simulator.game.plane?.airborne)); i++) await advanceTime(page, 500);
  await advanceTime(page, 3000);
  await page.keyboard.up('w');
  const up = await state(page);
  expect(up.y - start.y).toBeGreaterThan(5);
  // Space flings presents out of the sack, just for fun.
  const presents = () => page.evaluate(() => (window as unknown as { simulator: { santaPresents(): number } }).simulator.santaPresents());
  expect(await presents()).toBe(0);
  await page.keyboard.down('Space');
  await advanceTime(page, 1000);
  await page.keyboard.up('Space');
  expect(await presents()).toBeGreaterThan(15);
  // So does the primary fire button.
  const bySpace = await presents();
  await page.mouse.down();
  await advanceTime(page, 1000);
  await page.mouse.up();
  expect(await presents()).toBeGreaterThan(bySpace + 15);
  // The team bends as the sleigh turns: on the rudder a moment, the links swing off straight.
  type Rigged = { vehicles: Map<string, { rig: { teamLinks: { getLocalEulerAngles(): { x: number; y: number; z: number } }[] } }> };
  const bend = () =>
    page.evaluate(() =>
      Math.max(
        ...(window as unknown as { simulator: Rigged }).simulator.vehicles.get('airfield-sleigh')!.rig.teamLinks.map((l) => {
          const e = l.getLocalEulerAngles();
          return Math.max(Math.abs(e.x), Math.abs(e.y), Math.abs(e.z));
        }),
      ),
    );
  expect(await bend()).toBeLessThan(5);
  await page.keyboard.down('d');
  await advanceTime(page, 1000);
  const turning = await bend();
  await page.keyboard.up('d');
  expect(turning).toBeGreaterThan(0.5);
  // Slow flight: level at 15 mph, the yoke centered and the reindeer at an easy trot, it holds its height.
  type Slow = {
    game: {
      trim: number;
      centerYoke(): void;
      arcadeHold: object;
      plane: {
        engine: number;
        controls: { throttle: number };
        body: { yaw: number; position: { y: number }; velocity: unknown; angular: unknown; orientation: { constructor: { fromYawPitchRoll(yaw: number): unknown } } & object };
      };
    };
  };
  const slow = () =>
    page.evaluate(() => {
      const p = (window as unknown as { simulator: Slow }).simulator.game.plane;
      const v = p.body.velocity as { x: number; y: number; z: number };
      return { y: p.body.position.y, speed: Math.hypot(v.x, v.y, v.z) };
    });
  // Set level by hand below, so what Arcade holds is too, not the climb it was left in.
  const level = { path: 0, bank: 0, slip: 0, last: null };
  await page.evaluate((level) => {
    const { game } = (window as unknown as { simulator: Slow }).simulator;
    const b = game.plane.body;
    const yaw = b.yaw;
    const V = (b.velocity as object).constructor as new (x: number, y: number, z: number) => unknown;
    b.orientation = b.orientation.constructor.fromYawPitchRoll(yaw) as typeof b.orientation;
    b.position.y += 80;
    b.velocity = new V(-Math.sin(yaw) * 6.7, 0, -Math.cos(yaw) * 6.7);
    b.angular = new V(0, 0, 0);
    game.plane.controls.throttle = game.plane.engine = 0.12;
    game.trim = 0;
    game.centerYoke();
    game.arcadeHold = level;
  }, level);
  await advanceTime(page, 1000);
  const before = await slow();
  await advanceTime(page, 6000);
  const after = await slow();
  expect(Math.abs(after.y - before.y)).toBeLessThan(8);
  expect(after.speed).toBeLessThan(11);
  // Back at 30 m/s, S closes the throttle and the yoke comes back: the reindeer rein in.
  await page.evaluate((level) => {
    const { game } = (window as unknown as { simulator: Slow }).simulator;
    const b = game.plane.body;
    const V = (b.velocity as object).constructor as new (x: number, y: number, z: number) => unknown;
    b.orientation = b.orientation.constructor.fromYawPitchRoll(b.yaw) as typeof b.orientation;
    b.velocity = new V(-Math.sin(b.yaw) * 30, 0, -Math.cos(b.yaw) * 30);
    b.angular = new V(0, 0, 0);
    game.plane.controls.throttle = game.plane.engine = 1;
    game.trim = 0;
    game.centerYoke();
    game.arcadeHold = level;
  }, level);
  await look(page, 0, 175);
  await page.keyboard.down('s');
  await advanceTime(page, 2500);
  await page.keyboard.up('s');
  // It trades the first of its speed for height as the nose comes up, then stays slow.
  let slowest = Infinity;
  for (let i = 0; i < 11; i++) {
    await advanceTime(page, 500);
    slowest = Math.min(slowest, (await slow()).speed);
  }
  expect(slowest).toBeLessThan(10);
  expect((await slow()).speed).toBeLessThan(20);
  await page.evaluate(() => (window as unknown as { simulator: Slow }).simulator.game.centerYoke());
  // Summer comes while you fly it: the sleigh stays yours, and the Iskra is back on its spot.
  await choose(page, 'Season', 'summer');
  expect(await ids()).toContain('jet');
  await expect(page.locator('#mode')).toHaveText("Santa's sleigh");
});

test('the sailboats at anchor are frozen into the bay in winter: they stay put and upright, and one boarded goes nowhere', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  type Bay = { game: import('../../src/gameplay/simulation').Simulation };
  const boats = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Bay }).simulator;
      return game.vehicles.filter((e) => e.id.startsWith('anchored-')).map((e) => ({ id: e.id, x: e.physics.body.position.x, y: e.physics.body.position.y, z: e.physics.body.position.z, up: e.physics.body.up.y }));
    });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  const summer = await boats();
  expect(summer).toHaveLength(14);
  await choose(page, 'Season', 'winter');
  // Out on the ice beside the sailboat deepest in it, so the boats round it are awake.
  const id = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Bay }).simulator;
    const ice = (game.world as unknown as { ice: { edge(x: number, z: number): number } }).ice;
    const deepest = game.vehicles.filter((e) => e.id.startsWith('anchored-')).sort((a, b) => ice.edge(b.physics.body.position.x, b.physics.body.position.z) - ice.edge(a.physics.body.position.x, a.physics.body.position.z))[0];
    const door = game.entryPoint(deepest.id, -1);
    game.travel({ x: door.x, z: door.z, yaw: 0 });
    return deepest.id;
  });
  await captureMouse(page, 'Resume');
  await advanceTime(page, 5000);
  for (const b of await boats()) {
    const before = summer.find((s) => s.id === b.id)!;
    expect(Math.hypot(b.x - before.x, b.z - before.z), b.id).toBeLessThan(1);
    expect(Math.abs(b.y - before.y), b.id).toBeLessThan(1);
    expect(b.up, b.id).toBeGreaterThan(0.95);
  }
  // Aboard it with the motor on and the sails up, it's held fast.
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Sailboat');
  const start = (await boats()).find((b) => b.id === id)!;
  await page.keyboard.down('w');
  await advanceTime(page, 4000);
  await page.keyboard.up('w');
  const end = (await boats()).find((b) => b.id === id)!;
  expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(0.5);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('frozen-in.png') });
});
