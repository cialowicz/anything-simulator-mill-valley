// The car radio (specs/89-car-radio.md), playing a made-up tone in place of the stations.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, openSettings, skipDrawing, startPlaying, state } from './controls';
import { stations } from '../../src/gameplay/car-radio';
import type { Simulation } from '../../src/gameplay/simulation';
import type { SoundSystem } from '../../src/audio/sound';

type Radio = { state: { station: string | null; status: string; connected: string } };
type Sim = { simulator: { game: Simulation; audio: SoundSystem; carRadio: Radio } };

/** A minute of a 440 Hz tone, at −20 dB of full scale. */
function tone() {
  const rate = 8000,
    n = rate * 60,
    wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + n * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(3277 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2);
  return wav;
}

/** Answers for every station, and lists who was asked; nothing reaches the internet. */
async function onAir(page: Page) {
  const air = { asked: [] as string[], down: false };
  const body = tone();
  const songs: Record<string, object> = {
    'api.kexp.org': { results: [{ play_type: 'trackplay', song: 'Upside Down', artist: 'Diana Ross' }] },
    'data.bff.fm': { title: 'Skating', artist: 'Andrew Bird' },
    'radiocloud.pro': { data: { title: 'Can We Go?', artist: 'MYTH' } },
  };
  await page.route(/^https:/, async (route) => {
    air.asked.push(route.request().url());
    if (air.down) return route.abort();
    const song = songs[new URL(route.request().url()).hostname];
    if (song) return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, json: song });
    await route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' }, body });
  });
  return air;
}
const radio = (page: Page) => page.evaluate(() => (window as unknown as Sim).simulator.carRadio.state);
/** Steps the game until the radio is `status`: the stream itself runs by the real clock. */
const waitFor = (page: Page, status: string) =>
  expect(async () => {
    await advanceTime(page, 80);
    expect((await radio(page)).status).toBe(status);
  }).toPass({ timeout: 20_000, intervals: [100] });
/** What's under a panel, or `clipped` by the screen. */
const overlaps = (page: Page, panel: string) =>
  page.locator(panel).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hits = [...document.querySelectorAll<HTMLElement>('#pause, #full-screen-corner, #touch .tb, #touch .touch-top button, #touch .stick, #touch .lever, #hud .instrument, #compass, #prompt, #keys, #direction, #car-radio, #radio-tip')]
      .filter((e) => e !== el)
      .map((e) => ({ name: e.id || e.className, b: e.getBoundingClientRect() }))
      .filter(({ b }) => b.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
      .map((e) => e.name);
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) hits.push('clipped');
    return hits;
  });
/** Stands you at the driver's door of the nearest car. */
async function toTheDoor(page: Page) {
  await page.evaluate(() => {
    const { game } = (window as unknown as Sim).simulator;
    const apart = (v: (typeof game.vehicles)[number]) => Math.hypot(v.physics.body.position.x - game.walker.x, v.physics.body.position.z - game.walker.z);
    const car = game.vehicles.filter((v) => v.spec.kind === 'car' && !v.spec.bike).sort((a, b) => apart(a) - apart(b))[0];
    const door = game.entryPoint(car.id, -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
}

test('/ turns it on, , and . change stations, and it goes when you do', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  const air = await onAir(page);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const panel = page.locator('#car-radio');
  const line = panel.locator('strong');
  const under = panel.locator('.dial span');
  const tip = page.locator('#radio-tip');
  await advanceTime(page, 200);
  await expect(tip).toBeHidden();
  await expect(panel).toBeHidden();
  await toTheDoor(page);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(tip).toContainText('Press / to turn it on or off');
  await page.keyboard.press('.');
  await advanceTime(page, 100);
  // Off, there's just the power, with its key.
  await expect(panel).toBeVisible();
  await expect(panel.locator('.power kbd')).toHaveText('/');
  await expect(line).toBeHidden();
  // Nothing has been asked for before it's turned on.
  expect(air.asked).toEqual([]);

  await page.keyboard.press('/');
  await advanceTime(page, 100);
  await expect(tip).toBeHidden();
  await expect(line).toHaveText(stations[0].name);
  await waitFor(page, 'playing');
  await expect(under).toHaveText(stations[0].about);
  // Heard through the game's own mixer.
  await expect
    .poll(async () => {
      await advanceTime(page, 80);
      return page.evaluate(() => {
        const { meter, heard } = (window as unknown as { simulator: { audio: { carRadio: { meter: AnalyserNode; heard: Float32Array<ArrayBuffer> } } } }).simulator.audio.carRadio;
        meter.getFloatTimeDomainData(heard);
        return Math.max(...heard);
      });
    })
    .toBeGreaterThan(0.03);

  // Driving goes on while the station's changed.
  await page.keyboard.down('w');
  await advanceTime(page, 1000);
  await page.keyboard.press('.');
  await advanceTime(page, 1000);
  await page.keyboard.up('w');
  expect((await state(page)).speed).toBeGreaterThan(2);
  await expect(line).toContainText(stations[1].name);
  expect((await radio(page)).connected).toBe(stations[1].url);
  await page.keyboard.press(',');
  await page.keyboard.press(',');
  await advanceTime(page, 100);
  await expect(line).toContainText(stations.at(-1)!.name);

  await page.keyboard.press('/');
  await advanceTime(page, 100);
  await expect(line).toBeHidden();
  await expect(panel).toBeVisible();
  expect((await radio(page)).connected).toBe('');

  // Out of the car it's let go of, and back in it's still on.
  await page.keyboard.press('/');
  await waitFor(page, 'playing');
  await page.keyboard.down(' ');
  await advanceTime(page, 2500);
  await page.keyboard.up(' ');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await state(page)).mode).toBe('foot');
  expect(await radio(page)).toMatchObject({ station: null, status: 'off', connected: '' });
  await expect(panel).toBeHidden();
  await toTheDoor(page);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await radio(page)).station).toBe(stations.at(-1)!.id);
  await expect(tip).toBeHidden();
});

test('keeps trying a station that is down, and through a pause', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  const air = await onAir(page);
  air.down = true;
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await toTheDoor(page);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await page.keyboard.press('/');
  await waitFor(page, 'lost');
  await expect(page.locator('#car-radio .dial span')).toHaveText('No signal');
  air.down = false;
  await waitFor(page, 'playing');

  // A short pause keeps it; a long one lets it go, and it's back on Resume.
  await page.keyboard.press('Escape');
  await advanceTime(page, 5000);
  expect((await radio(page)).connected).not.toBe('');
  await openSettings(page);
  const volume = page.getByLabel('Radio volume');
  await expect(volume).toHaveValue('0.7');
  await volume.fill('0.4');
  expect(await page.evaluate(() => (window as unknown as Sim).simulator.audio.radioVolume)).toBe(0.4);
  await advanceTime(page, 17_000);
  expect((await radio(page)).connected).toBe('');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await waitFor(page, 'playing');
});

test.describe('by touch', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 0.5 });

  test('the panel’s buttons and song, and every station under ⋯', async ({ page, browserName }) => {
    test.setTimeout(240_000);
    const air = await onAir(page);
    await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
    await page.locator('#touch-tip-ok').tap();
    await skipDrawing(page);
    await advanceTime(page, 200);
    await toTheDoor(page);
    await page.getByRole('button', { name: 'Use', exact: true }).tap();
    await advanceTime(page, 200);
    const tip = page.locator('#radio-tip');
    await expect(tip).toContainText('Tap the power button');
    for (const [width, height] of [[1180, 820], [820, 1180], [390, 844], [844, 390], [667, 320], [874, 290]]) {
      await page.setViewportSize({ width, height });
      await advanceTime(page, 150);
      if (height >= 390) expect(await overlaps(page, '#radio-tip'), `the tip at ${width}`).toEqual([]);
      await advanceTime(page, 500);
      await expect(page.locator('#car-radio .power')).toBeVisible();
      expect(await overlaps(page, '#car-radio'), `the panel at ${width}`).toEqual([]);
      await page.getByRole('button', { name: 'Actions' }).tap();
      await page.getByRole('menuitem', { name: /^Radio ?›?$/ }).tap();
      await advanceTime(page, 80);
      await expect(page.getByRole('menuitem')).toHaveCount(stations.length + 2);
      // The last can be reached, scrolling.
      await page.getByRole('menuitem', { name: stations.at(-1)!.name }).scrollIntoViewIfNeeded();
      await expect(page.getByRole('menuitem', { name: stations.at(-1)!.name })).toBeInViewport();
      await page.getByRole('button', { name: 'Actions' }).tap();
      await advanceTime(page, 80);
    }
    expect(air.asked).toEqual([]);
    const panel = page.locator('#car-radio');
    const button = (name: string) => panel.getByRole('button', { name });
    await button('Radio power').tap();
    await waitFor(page, 'playing');
    await expect(panel.locator('strong')).toHaveText(stations[0].name);
    await expect(button('Radio power')).toHaveAttribute('aria-pressed', 'true');
    // On, it's wider, and still clear, with room for a thumb on each button.
    for (const [width, height] of [[874, 290], [667, 320], [844, 390], [390, 844], [820, 1180], [1180, 820]]) {
      await page.setViewportSize({ width, height });
      await advanceTime(page, 650);
      expect(await overlaps(page, '#car-radio'), `on at ${width}`).toEqual([]);
      // Off your car, but on the smallest phone.
      const b = (await panel.boundingBox())!;
      const over = b.x < width * 0.56 && b.x + b.width > width * 0.44 && b.y < height * 0.75 && b.y + b.height > height * 0.35;
      if (width !== 667) expect(over, `over the car at ${width}`).toBe(false);
      for (const name of ['Station before', 'Station after', 'Radio power']) {
        const b = (await button(name).boundingBox())!;
        expect(Math.min(b.width, b.height), `${name} at ${width}`).toBeGreaterThan(43.9);
      }
    }
    await button('Station after').tap();
    await advanceTime(page, 100);
    await expect(panel.locator('strong')).toHaveText(stations[1].name);
    // With a finger on the stick, Safari sends the lift and no click.
    for (const type of ['pointerdown', 'pointerup']) await button('Station before').dispatchEvent(type, { pointerId: 7, pointerType: 'touch' });
    await advanceTime(page, 100);
    await expect(panel.locator('strong')).toHaveText(stations[0].name);
    await button('Radio power').tap();
    await advanceTime(page, 100);
    await expect(panel.locator('strong')).toBeHidden();
    expect((await radio(page)).connected).toBe('');
    // Into an airplane: the same station, clear of the stick, the lever and the instruments.
    await button('Radio power').tap();
    await button('Station after').tap();
    await waitFor(page, 'playing');
    await page.evaluate(() => (window as unknown as Sim).simulator.game.startFlight('plane', { x: 0, z: -2000, y: 900, yaw: 0, speed: 55 }));
    await waitFor(page, 'playing');
    expect((await state(page)).mode).toBe('plane');
    expect(await radio(page)).toMatchObject({ station: stations[1].id, connected: stations[1].url });
    for (const [width, height] of [[667, 320], [844, 390], [390, 844], [820, 1180], [1180, 820]]) {
      await page.setViewportSize({ width, height });
      await advanceTime(page, 650);
      await expect(button('Radio power')).toBeVisible();
      expect(await overlaps(page, '#car-radio'), `flying at ${width}`).toEqual([]);
    }
    const choose = async (name: string) => {
      await page.getByRole('button', { name: 'Actions' }).tap();
      await page.getByRole('menuitem', { name: /^Radio ?›?$/ }).tap();
      await page.getByRole('menuitem', { name, exact: true }).tap();
      await advanceTime(page, 100);
    };
    await choose(stations[2].name);
    await waitFor(page, 'playing');
    expect(await radio(page)).toMatchObject({ station: stations[2].id, connected: stations[2].url });
    await choose('KEXP');
    await waitFor(page, 'playing');
    await advanceTime(page, 80);
    await expect(async () => {
      await advanceTime(page, 80);
      await expect(panel.locator('.dial span')).toHaveText('Upside Down · Diana Ross', { timeout: 200 });
    }).toPass({ timeout: 10_000 });
    await choose('Off');
    expect(await radio(page)).toMatchObject({ station: null, connected: '' });
  });

  test('goes with you from a scooter to a sailboat, clear of the sailing dials', async ({ page, browserName }) => {
    test.setTimeout(240_000);
    await onAir(page);
    await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
    await page.locator('#touch-tip-ok').tap();
    await skipDrawing(page);
    await advanceTime(page, 200);
    const panel = page.locator('#car-radio');
    const power = panel.getByRole('button', { name: 'Radio power' });
    const board = async (model: string) => {
      const id = await page.evaluate((model) => {
        const { game } = (window as unknown as Sim).simulator;
        const it = game.vehicles.find((v) => v.model === model)!;
        // From the dock, or swimming if there's none; on the side away from what's parked next to it.
        const others = game.vehicles.filter((v) => v !== it).map((v) => v.physics.body.position);
        const room = (d: { x: number; z: number }) => Math.min(...others.map((o) => Math.hypot(o.x - d.x, o.z - d.z)));
        const doors = [-1, 1].map((side) => game.entryPoint(it.id, side)).sort((a, b) => room(b) - room(a));
        const door = doors.find((d) => d.y > game.world.waterLevel) ?? doors[0];
        Object.assign(game.walker, { x: door.x, z: door.z, y: Math.max(door.y, game.world.waterLevel - 1.25) });
        return it.id;
      }, model);
      await advanceTime(page, 200);
      await page.getByRole('button', { name: 'Use', exact: true }).tap();
      await advanceTime(page, 300);
      expect((await state(page)).mode).toBe(id);
    };
    const clear = async (what: string) => {
      for (const [width, height] of [[667, 320], [844, 390], [390, 844], [820, 1180], [1180, 820]]) {
        await page.setViewportSize({ width, height });
        await advanceTime(page, 650);
        await expect(power).toBeVisible();
        expect(await overlaps(page, '#car-radio'), `${what} at ${width}`).toEqual([]);
      }
    };
    await board('scooter');
    await power.tap();
    await waitFor(page, 'playing');
    await panel.getByRole('button', { name: 'Station after' }).tap();
    await clear('riding');
    await page.getByRole('button', { name: 'Use', exact: true }).tap();
    await advanceTime(page, 1500);
    expect(await radio(page)).toMatchObject({ station: null, connected: '' });
    await board('sloop');
    await waitFor(page, 'playing');
    expect(await radio(page)).toMatchObject({ station: stations[1].id, connected: stations[1].url });
    await clear('sailing');
  });
});
