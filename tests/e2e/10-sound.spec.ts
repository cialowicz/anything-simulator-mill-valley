import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, openSettings, skipDrawing } from './controls';
import { loops, samples, winterLoops, winterSamples, winterSongs } from '../../src/audio/samples';
import { horns } from '../../src/audio/horns';
import { readFileSync } from 'node:fs';

/** What the encoder wrote down for each recording (src/audio/encoded.json), read as is: the test runner won't import JSON. */
const encoded: Record<string, { loudness?: number }> = JSON.parse(readFileSync(new URL('../../src/audio/encoded.json', import.meta.url), 'utf8')).files;

test.use({ deviceScaleFactor: 0.5 });

type SoundReport = {
  context: string;
  engine: string;
  samples: number;
  loops: number;
  planeLoop: string | null;
  freewheel: number;
  siren: boolean;
  sirenKind: string;
  turbine: 'up' | 'down' | null;
  hornNotes: number[];
  lastSample: string | null;
  recent: string[];
  radios: string[];
  echo: { street: number; canyon: number };
  engineFreq: number;
  engineGain: number;
  horn: boolean;
  rain: { model: string; rain: number; roof: boolean };
  ambience: { loaded: number; birds: number; crickets: number; town: number; surf: number; underwater: number; cutoff: number };
  fire: { loaded: boolean; gain: number };
  tires: { modeled: boolean; road: number; squeal: number };
  body: { world: { gain: number; cutoff: number }; own: { gain: number; cutoff: number } };
};
type Sim = { game: import('../../src/gameplay/simulation').Simulation; audio: { state: SoundReport } };

const sound = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state);

/** Puts the walker at a vehicle's door and gets in. */
async function board(page: Page, id: string) {
  await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint(id, -1));
  }, id);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
}

test('sound starts with Play, recordings and the modeled engine load, downtown echoes like a street, the pistol plays a recorded shot, the Maluch revs, and H sounds the horn', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  await expect.poll(async () => (await sound(page)).engine).toBe('modeled');
  // Every recorded sound and engine loop loads.
  await expect.poll(async () => (await sound(page)).samples).toBe(Object.keys(samples).length);
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await advanceTime(page, 160);
  // Downtown, where you start, the buildings give a street echo.
  await expect.poll(async () => (await sound(page)).echo.street).toBeGreaterThan(0.1);
  const echo = (await sound(page)).echo;
  expect(echo.street).toBeGreaterThan(echo.canyon);
  // The pistol plays a recorded shot.
  await page.keyboard.press('2');
  await advanceTime(page, 160);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  // (Its bullet's impact plays after it.)
  await expect.poll(async () => (await sound(page)).recent).toContain('pistol');
  await page.keyboard.press('0');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // In: the door, then the engine catching.
  expect((await sound(page)).lastSample).toBe('engineStart');
  const idle = await sound(page);
  expect(idle.engineGain).toBeGreaterThan(0);
  await page.keyboard.down('w');
  // With W held, listen twice before the wheels could catch up to the old fixed launch RPM.
  await advanceTime(page, 240);
  const launch = await sound(page);
  expect(launch.engineFreq).toBeGreaterThan(idle.engineFreq);
  await advanceTime(page, 560);
  expect((await sound(page)).engineFreq).toBeGreaterThan(launch.engineFreq * 1.05);
  await advanceTime(page, 1700);
  const revving = await sound(page);
  await page.keyboard.up('w');
  expect(revving.engineFreq).toBeGreaterThan(idle.engineFreq * 1.5);
  // Rolling, its modeled tires drum on the road.
  expect(idle.tires.modeled).toBe(true);
  expect(idle.tires.road).toBeLessThan(0.001);
  expect(revving.tires.road).toBeGreaterThan(0.005);
  await page.keyboard.press('h');
  await expect.poll(async () => (await sound(page)).horn).toBe(true);
  await driveFor(page, ['Space'], 2000);
  // Out: the engine off, then the door behind you.
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect((await sound(page)).lastSample).toBe('doorClose');
});

test('the BMX ticks its freewheel coasting and rings its bell, and the Cessna starts up and plays its recorded engine', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await board(page, 'bmx');
  await driveFor(page, ['w'], 2500);
  // Coasting, the freewheel ticks.
  await advanceTime(page, 200);
  expect((await sound(page)).freewheel).toBeGreaterThan(0);
  await page.keyboard.press('h');
  await expect.poll(async () => (await sound(page)).horn).toBe(true);
  await expect.poll(async () => (await sound(page)).lastSample).toBe('bell');
  await driveFor(page, ['Space'], 2500);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('foot');
  await board(page, 'plane');
  // Sitting down on the apron cranks the engine into life; it runs once it catches.
  await advanceTime(page, 300);
  expect((await sound(page)).recent).toContain('propStart');
  await page.keyboard.down('w');
  await advanceTime(page, 3500);
  await expect.poll(async () => (await sound(page)).planeLoop).toBe('piston');
  await page.keyboard.up('w');
});

test('the Iskra spools up in silence before its jet comes in, and winds down when you get out', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await board(page, 'jet');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('jet');
  // Only the starter's whine: no car's starter, and not the jet at full idle from the first moment.
  const spooling = await sound(page);
  expect(spooling.planeLoop).toBeNull();
  expect(spooling.recent).not.toContain('engineStart');
  await advanceTime(page, 4000);
  await expect.poll(async () => (await sound(page)).planeLoop).toBe('jet');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // The jet winds down with its turbine, rather than cutting out.
  expect(await sound(page)).toMatchObject({ planeLoop: 'jet', turbine: 'down' });
  await advanceTime(page, 6000);
  expect((await sound(page)).planeLoop).toBeNull();
  // In and straight out again: the start doesn't run on without you.
  await board(page, 'jet');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('foot');
  expect((await sound(page)).turbine).not.toBe('up');
});

test("L wails a police cruiser's siren, and its V8 burbles", async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).engine).toBe('modeled');
  await board(page, 'police-0');
  expect((await sound(page)).siren).toBe(false);
  // A V8 at idle fires four times per turn.
  await expect.poll(async () => (await sound(page)).engineFreq).toBeCloseTo((800 / 60) * 4, 0);
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  expect(await sound(page)).toMatchObject({ siren: true, sirenKind: 'police' });
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  expect((await sound(page)).siren).toBe(false);
});

test("the fire engine plays the Humvee's recorded diesel, and has its own siren and an air horn", async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await board(page, 'fire-engine');
  await expect(page.locator('#mode')).toHaveText('Fire engine');
  await expect.poll(async () => (await sound(page)).planeLoop).toBe('diesel');
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  expect(await sound(page)).toMatchObject({ siren: true, sirenKind: 'fire' });
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  expect((await sound(page)).siren).toBe(false);
  await page.keyboard.press('h');
  await expect.poll(async () => (await sound(page)).hornNotes).toEqual([...horns.fire.notes]);
});

test('a storm rains through the rain model, and drums on the roof from the driver\'s seat but not behind the chase camera', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).rain.model).toBe('modeled');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  // Heavy, though in a storm's wind it comes in waves with the gusts, softer in the lulls (specs/20-water.md#weather).
  expect((await sound(page)).rain.rain).toBeGreaterThan(0.65);
  expect((await sound(page)).rain.roof).toBe(false);
  await board(page, 'police-0');
  expect((await sound(page)).rain.roof).toBe(false);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect((await sound(page)).rain.roof).toBe(true);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect((await sound(page)).rain.roof).toBe(false);
});

// The recordings ship as MP3, which every browser decodes late (the codec's start delay) and
// long; the game measures the delay and cuts each sound back out. Each one, decoded as the game
// does, starts with its master WAV, as long, and a loop still wraps around without a click.
// And each stays at its own rate, not the context's 48 kHz: half the memory once decoded.
test('every recording decodes as the game plays it: in step with its master, as long, and loops seamless', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await page.route('**/sound-masters/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    return route.fulfill({ path: `sound-masters/${name}`, contentType: 'audio/wav' });
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  const list = [
    ...Object.values(samples).flatMap((s) => s.files.map((file) => ({ file, rate: s.rate, loop: false, plays: s.loudness }))),
    ...Object.values(loops).map((l) => ({ file: l.file, rate: l.rate, loop: true, plays: l.loudness })),
    // Winter's too (specs/48-seasons.md#sound): its sets, loops and the carolers' songs.
    ...Object.values(winterSamples).flatMap((s) => s.files.map((file) => ({ file, rate: s.rate, loop: false, plays: s.loudness }))),
    ...Object.values(winterLoops).map((l) => ({ file: l.file, rate: l.rate, loop: true, plays: l.loudness })),
    ...Object.values(winterSongs).flatMap((s) => s.files.map((file) => ({ file, rate: s.rate, loop: false, plays: s.loudness }))),
  ];
  const results = await page.evaluate(async (list) => {
    type Audio = { decode(ctx: AudioContext, file: string, rate: number): Promise<AudioBuffer>; ctx: AudioContext };
    const audio = (window as unknown as { simulator: { audio: Audio } }).simulator.audio;
    const ctx = audio.ctx;
    const out: { file: string; plays: number; rates: [number, number]; lag: number; inStep: number; lengths: [number, number]; seam: number; step: number; loudness: number }[] = [];
    for (const { file, rate, loop, plays } of list) {
      const decoded = await audio.decode(ctx, file, rate);
      const game = decoded.getChannelData(0);
      const wav = await (await fetch(`/sound-masters/${file.replace(/\.mp3$/, '.wav')}`)).arrayBuffer();
      // The master at its own rate, as it was recorded.
      const ref = (await new OfflineAudioContext(1, 1, rate).decodeAudioData(wav)).getChannelData(0);
      // The same MP3 as the browser decodes it, untouched: what the game's gain is on top of.
      const raw = (await new OfflineAudioContext(1, 1, rate).decodeAudioData(await (await fetch(`/audio/${file}`)).arrayBuffer())).getChannelData(0);
      // The lag that lines the game's sound up with its master, over its onset (the strike of a
      // bell, say, where a steady tone would match a whole cycle off just as well).
      const peak = ref.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      const onset = Math.max(0, ref.findIndex((v) => Math.abs(v) > 0.2 * peak));
      const from = Math.max(0, Math.min(onset - 500, ref.length - 3000)),
        to = Math.min(ref.length, from + 3000);
      const score = (l: number) => {
        let s = 0;
        for (let i = from; i < to; i++) s += ref[i] * (game[i + l] ?? 0);
        return s;
      };
      let lag = 0,
        top = -Infinity;
      for (let l = -300; l <= 300; l++) {
        const s = score(l);
        if (s > top) [top, lag] = [s, l];
      }
      // A ringing tone matches a cycle off almost as well as in step: in step, it's as good.
      const inStep = score(0) / top;
      // Its loudness on top of the MP3's own. A loop's MP3 also holds a stretch of it wrapped round
      // onto each end, so a loop's is by the second; a one-shot's ends are padded with silence.
      const steps = Array.from(game.subarray(1), (v, i) => Math.abs(v - game[i])).sort((a, b) => a - b);
      out.push({ file, plays, rates: [decoded.sampleRate, rate], lag, inStep, lengths: [game.length, ref.length], seam: loop ? Math.abs(game[0] - game[game.length - 1]) : 0, step: steps[Math.floor(steps.length * 0.99)], loudness: Math.sqrt((game.reduce((s, v) => s + v * v, 0) / Math.max(1e-12, raw.reduce((s, v) => s + v * v, 0))) * (loop ? raw.length / game.length : 1)) });
    }
    return out;
  }, list);
  for (const r of results) {
    expect(r.rates[0], r.file).toBe(r.rates[1]);
    expect(Math.abs(r.lag) <= 2 || r.inStep > 0.95, r.file).toBe(true);
    expect(Math.abs(r.lengths[0] - r.lengths[1]), r.file).toBeLessThanOrEqual(2);
    expect(r.seam, r.file).toBeLessThanOrEqual(2 * r.step + 0.01);
    // At its sound's loudness (specs/10-sound.md#loudness): the decoded MP3's energy times the
    // gain that brings its measured loudness to the one its sound plays at.
    const gain = 10 ** ((r.plays - encoded[r.file].loudness!) / 20);
    expect(r.loudness / gain, r.file).toBeGreaterThan(0.95);
    expect(r.loudness / gain, r.file).toBeLessThan(1.05);
  }
});

// Standing still on foot was silence (finding 5.1): now birds by day, the town's hum, surf on
// the shore, and crickets at night.
test('on foot, birds sing and the town hums downtown by day, heard from outside a closed car from the chase camera and muffled from its seat (the street and your own engine too), gone 300 m up, surf breaks at Stinson Beach, and crickets chirp at night', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&weather=clear');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).ambience.loaded, { timeout: 30_000 }).toBe(5);
  await advanceTime(page, 3000);
  const downtown = (await sound(page)).ambience;
  expect(downtown.birds).toBeGreaterThan(0.03);
  expect(downtown.town).toBeGreaterThan(0.05);
  expect(downtown.surf).toBe(0);
  expect(downtown.cutoff).toBe(20000);
  expect((await sound(page)).body.world).toEqual({ gain: 1, cutoff: 20000 });
  // In a closed car, from the chase camera, you hear it all from outside (specs/10-sound.md#cabin).
  await page.keyboard.press('0');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  const chase = await sound(page);
  expect(chase.ambience.cutoff).toBe(20000);
  expect(chase.ambience.birds).toBeGreaterThan(downtown.birds / 2);
  expect(chase.body.world).toEqual({ gain: 1, cutoff: 20000 });
  expect(chase.body.own).toEqual({ gain: 1, cutoff: 20000 });
  // From its seat, it comes through the body muffled.
  await page.keyboard.press('v');
  await advanceTime(page, 600);
  const inCar = (await sound(page)).ambience;
  expect(inCar.birds).toBeLessThanOrEqual(downtown.birds / 5);
  expect(inCar.town).toBeLessThanOrEqual(downtown.town / 5);
  expect(inCar.cutoff).toBeLessThanOrEqual(1000);
  // And so do the street's sounds, and your own engine, if less (specs/10-sound.md#cabin).
  const body = (await sound(page)).body;
  expect(body.world.cutoff).toBeLessThanOrEqual(1500);
  expect(body.world.gain).toBeLessThan(1);
  expect(body.own.cutoff).toBeGreaterThan(body.world.cutoff);
  expect(body.own.cutoff).toBeLessThan(20000);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // 300 m up, the birds are far below and gone, and the town's hum is faint and dull (#height).
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    const w = game.walker;
    Object.assign(w, { y: world.terrain.heightAt(w.x, w.z) + 300, vy: 0, airborne: true });
  });
  await advanceTime(page, 100);
  const high = (await sound(page)).ambience;
  expect(high.birds).toBe(0);
  expect(high.town).toBeLessThan(downtown.town / 2);
  expect(high.cutoff).toBeLessThan(3000);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    const w = game.walker;
    Object.assign(w, { y: world.terrain.heightAt(w.x, w.z), vy: 0, airborne: false });
  });
  // On the sand at Stinson Beach, where the Pacific's waves come in.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    const town = game.layout.places.find((p) => p.name === 'Stinson Beach')!.place;
    let s = 0,
      x = town.x,
      z = town.z;
    while (world.terrain.heightAt(x, z) > 0.4) {
      s += 2;
      x = town.x - 0.43 * s;
      z = town.z + 0.9 * s;
    }
    // 10 m up the sand from where it meets the water.
    Object.assign(game.walker, { x: town.x - 0.43 * (s - 10), z: town.z + 0.9 * (s - 10), vy: 0 });
  });
  await advanceTime(page, 1500);
  expect((await sound(page)).ambience.surf).toBeGreaterThan(0.15);
  // Night.
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await openSettings(page);
  await page.getByLabel('Time of day').selectOption('night');
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 1500);
  const night = (await sound(page)).ambience;
  expect(night.crickets).toBeGreaterThan(0.03);
  expect(night.birds).toBeLessThan(0.005);
});


// Diving in, swimming and going under were silent (finding 5.5).
// The sound is heard where the camera is (specs/10-sound.md#sound-in-space): a chase camera
// swung low behind a boat dips under the water, and everything goes muffled with it.
test('a chase camera that dips under the water behind a boat hears the deep, muffled', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).ambience.loaded, { timeout: 30_000 }).toBe(5);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Schoonmaker Point Marina' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const id = await page.evaluate(() => {
    const game = (window as unknown as { simulator: Sim }).simulator.game;
    const boat = game.vehicles.find((e) => e.model === 'runabout' && e.id.startsWith('marina-'))!;
    const doors = [-1, 1].map((side) => game.entryPoint(boat.id, side));
    const door = doors.find((d) => d.y > game.world.waterLevel) ?? doors[0];
    Object.assign(game.walker, { ...door, y: Math.max(door.y, game.world.waterLevel - 1.25) });
    return boat.id;
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe(id);
  // Level behind it, the camera's above the water: birds, and no murmur.
  expect((await sound(page)).ambience.underwater).toBe(0);
  expect((await sound(page)).ambience.birds).toBeGreaterThan(0);
  // Looking up from behind swings the camera down under the water.
  const under = () =>
    page.evaluate(() => {
      const sim = (window as unknown as { simulator: Sim & { cameraRig: { camera: { getPosition(): { x: number; y: number; z: number } } } } }).simulator;
      const eye = sim.cameraRig.camera.getPosition();
      return eye.y < sim.game.surfaceAt(eye.x, eye.z);
    });
  await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.lookPitch = 1.05));
  await advanceTime(page, 600);
  expect(await under()).toBe(true);
  await expect(page.locator('body')).toHaveClass(/underwater/);
  const deep = (await sound(page)).ambience;
  expect(deep.underwater).toBeGreaterThan(0);
  expect(deep.birds).toBe(0);
  // Level again, it's back above.
  await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.lookPitch = 0));
  await advanceTime(page, 600);
  expect(await under()).toBe(false);
  expect((await sound(page)).ambience.underwater).toBe(0);
});

test('dropping into the bay splashes, and diving under brings the murmur of the deep', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).ambience.loaded, { timeout: 30_000 }).toBe(5);
  // 6 m over Richardson Bay, 12 m deep.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, { x: 5000, z: 3000, y: 6, vy: 0, swimming: false, airborne: true });
  });
  await advanceTime(page, 2000);
  expect((await sound(page)).lastSample).toBe('splash');
  expect((await sound(page)).ambience.underwater).toBe(0);
  await page.keyboard.down('c');
  await advanceTime(page, 1500);
  await page.keyboard.up('c');
  expect((await sound(page)).ambience.underwater).toBeGreaterThan(0.2);
  expect((await sound(page)).ambience.birds).toBe(0);
});

// Burning vehicles had no crackle (finding 5.6).
test('a car on fire roars and crackles beside you, and falls quiet once you walk away', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&weather=clear');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).fire.loaded, { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim & { traffic: import('../../src/gameplay/traffic').Traffic } }).simulator;
    const w = game.walker;
    const car = traffic.cars.reduce((a, b) => (Math.hypot(a.x - w.x, a.z - w.z) < Math.hypot(b.x - w.x, b.z - w.z) ? a : b));
    car.fire = 30;
    Object.assign(w, { x: car.x + 6, z: car.z });
  });
  await advanceTime(page, 500);
  expect((await sound(page)).fire.gain).toBeGreaterThan(0.2);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.walker.x += 300;
  });
  await advanceTime(page, 500);
  expect((await sound(page)).fire.gain).toBe(0);
});


// Only your own car's crashes made a sound; an aircraft coming down was silent (finding 5.2).
test('an airplane crashing 30 m away crunches where it lies', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  await expect.poll(async () => (await sound(page)).samples, { timeout: 30_000 }).toBeGreaterThan(20);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const plane = game.vehicles.find((e) => e.spec.kind === 'plane')!;
    const at = plane.physics.body.position;
    Object.assign(game.walker, { x: at.x + 30, z: at.z, y: at.y });
  });
  await advanceTime(page, 300);
  expect((await sound(page)).recent).not.toContain('crash');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const plane = game.vehicles.find((e) => e.spec.kind === 'plane')!;
    (plane.physics as unknown as { crash(reason: string): void }).crash('Crashed into the ground');
  });
  await advanceTime(page, 300);
  expect((await sound(page)).recent).toContain('crash');
});

// You landed and got hurt without a sound (finding 5.9).
test('dropped from 15 m onto the road, you land with a thud and grunt', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  await skipDrawing(page);
  await expect.poll(async () => (await sound(page)).samples, { timeout: 30_000 }).toBeGreaterThan(20);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, { y: game.walker.y + 15, vy: 0, airborne: true });
  });
  await advanceTime(page, 2500);
  const heard = (await sound(page)).recent;
  expect(heard).toContain('land');
  expect(heard).toContain('hurtLow');
});

// The radio (specs/10-sound.md#the-radio): a call from the story plays chatter for its speaker.
test('a radio call plays chatter in its speaker’s voice', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  // The calls are recordings: loaded with the rest.
  await expect.poll(async () => (await sound(page)).samples).toBe(Object.keys(samples).length);
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.message('📻 Ranger Kai: Meet me at the grade.', 5));
  await advanceTime(page, 100);
  expect((await sound(page)).radios).toEqual(['Ranger Kai']);
  // An ordinary message plays none.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.message('Kai: Road’s clear!', 5));
  await advanceTime(page, 100);
  expect((await sound(page)).radios).toEqual(['Ranger Kai']);
});
