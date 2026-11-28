// Retakes the README and player's guide screenshots in docs/screenshots/.
//
//   npm run screenshots              every shot
//   npm run screenshots -- fly dive  just these shots
//
// Builds the game into a temporary folder, serves it with `vite preview` on a free port, and
// stages each scene in a headed Chromium through the page's `window.simulator` debug hook:
// it moves the player, sets the time of day and weather, boards vehicles, adds monsters,
// and for a few cinematic views holds the camera in place with the HUD hidden. Headed, so
// the real GPU draws (Metal on macOS). Each shot is a fresh page, saved as a 1280×720 JPEG.
// Run `npx playwright install chromium` first if Playwright's browsers aren't installed.
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'screenshots');
const vite = join(root, 'node_modules', '.bin', 'vite');
const only = process.argv.slice(2);

// The page lays out at 1600×900, like a laptop window, and is saved at 1280×720.
const viewport = { width: 1600, height: 900 };
const scale = 0.8;

const wait = (page, ms) => page.waitForTimeout(ms);
const sim = (page, fn, arg) => page.evaluate(fn, arg);

async function snap(page, name) {
  await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 });
  console.log(`  saved docs/screenshots/${name}.jpg`);
}

/** Taps a key long enough for a simulation step to see it. */
async function tap(page, key) {
  await page.keyboard.down(key);
  await wait(page, 250);
  await page.keyboard.up(key);
}

async function play(page) {
  await page.getByRole('button', { name: 'Play' }).click();
  await page.locator('#hud').waitFor({ state: 'visible' });
}

/** Picks Superhero and a hero in the menu's You tab, then plays as him. */
async function playAs(page, hero) {
  await page.getByRole('tab', { name: 'You' }).click();
  await page.locator('#play-as [data-mode="hero"]').click();
  await page.getByRole('button', { name: hero }).click();
  await play(page);
}

/** Gets into a vehicle at Bolinas Mesa Air Base, fast-traveling there first. */
async function boardAtBase(page, id) {
  await travel(page, 'Bolinas Mesa Air Base');
  await sim(
    page,
    (id) => {
      const { game } = window.simulator;
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
    },
    id,
  );
  await wait(page, 600);
}

/** Fast travel from the pause menu. */
async function travel(page, place) {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: place }).click();
  await page.getByRole('button', { name: 'Resume' }).click().catch(() => {});
  await wait(page, 800);
}

/** Holds the time of day (in hours) and sets the weather. */
async function setSky(page, hour, weather = 'clear') {
  await sim(
    page,
    ([hour, weather]) => {
      const { clock, weather: w } = window.simulator;
      clock.setting = 'noon';
      clock.time = hour;
      w.setting = weather;
    },
    [hour, weather],
  );
}

async function hideHud(page) {
  await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas#game { visibility: visible !important }' });
}

/**
 * Holds the camera at `eye`, looking at `at`, every frame. It moves the camera on `update`,
 * after the game's own camera, because the camera-relative projection reads the camera in
 * the game's `prerender` handler, which runs before any added later.
 */
async function freeCam(page, eye, at) {
  await sim(
    page,
    ([eye, at]) => {
      const { app } = window.simulator;
      const cam = app.root.findByName('Camera');
      window.shotCam = { eye, at };
      if (window.shotHooked) return;
      window.shotHooked = true;
      app.on('update', () => {
        const c = window.shotCam;
        cam.setPosition(c.eye[0], c.eye[1], c.eye[2]);
        cam.lookAt(c.at[0], c.at[1], c.at[2]);
      });
    },
    [eye, at],
  );
}

/** Gets into a vehicle by its id: stand at its door and press E. */
async function board(page, id) {
  await sim(
    page,
    (id) => {
      const { game } = window.simulator;
      const b = game.entry(id).physics.body.position;
      game.travel({ x: b.x + 4, z: b.z + 4, yaw: 0 });
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
    },
    id,
  );
  await wait(page, 300);
}

/** The top of Mt. Tamalpais: the highest point of the terrain. */
const summit = (page) =>
  sim(page, () => {
    const t = window.simulator.world.terrain;
    let best = { x: 0, z: 0, h: -Infinity };
    for (let x = t.minX; x < t.maxX; x += 30)
      for (let z = t.minZ; z < t.maxZ; z += 30) {
        const h = t.heightAt(x, z);
        if (h > best.h) best = { x, z, h };
      }
    return best;
  });

/** Lifts a parked airplane `up` meters into the air, pointed at the summit, at `speed` m/s. */
async function launch(page, id, up, speed) {
  const top = await summit(page);
  await sim(
    page,
    ([id, up, speed, top]) => {
      const { game, world } = window.simulator;
      const p = game.entry(id).physics;
      const q = p.body.position;
      p.place(world, q.x, q.z, Math.atan2(-(top.x - q.x), -(top.z - q.z)));
      p.body.position = p.body.position.add(p.body.up.scale(up));
      p.body.velocity = p.body.forward.scale(speed);
      p.airborne = true;
      p.engine = 0.8;
      p.controls = { ...p.controls, throttle: 0.8 };
      game.center();
    },
    [id, up, speed, top],
  );
}

/**
 * Moves the camera every frame to where `follow` (the source of a function run in the page,
 * returning `{ eye, at }`) says, for a shot of something on the move.
 */
async function followCam(page, follow) {
  await page.evaluate(`window.shotFollow = ${follow}`);
  await sim(page, () => {
    const { app } = window.simulator;
    const cam = app.root.findByName('Camera');
    app.on('update', () => {
      const v = window.shotFollow();
      if (!v) return;
      cam.setPosition(v.eye[0], v.eye[1], v.eye[2]);
      cam.lookAt(v.at[0], v.at[1], v.at[2]);
    });
  });
}

/** Hides the story's yellow objective beacon, which would stand in the middle of a view. */
async function hideBeacon(page) {
  await sim(page, () => {
    const { app } = window.simulator;
    app.on('update', () => {
      const beacon = app.root.findByName('Objective beacon');
      if (beacon) beacon.enabled = false;
    });
  });
}

/** Walks up to someone in `activities.map` (Lou, Chief Ruiz…), talks, and says `yes`. */
async function agree(page, who, yes) {
  const at = await sim(page, (who) => window.simulator.activities.map[who], who);
  await sim(page, (at) => window.simulator.game.travel({ x: at.x + 1.5, z: at.z, yaw: Math.PI / 2 }), at);
  await wait(page, 1500);
  await page.keyboard.press('e');
  await page.locator('#dialogue').waitFor({ state: 'visible' });
  for (let i = 0; i < 6 && (await page.locator('#dialogue').isVisible()); i++) {
    const answer = page.locator('#dialogue-choices button', { hasText: yes });
    await ((await answer.count()) ? answer : page.locator('#dialogue-choices button').first()).click();
    await wait(page, 300);
  }
  await page.getByRole('button', { name: 'Resume' }).click().catch(() => {});
  await wait(page, 500);
}

/** Gets into a vehicle by its id from where you stand: its door, then E. */
async function getIn(page, id) {
  await sim(page, (id) => Object.assign(window.simulator.game.walker, window.simulator.game.entryPoint(id, -1)), id);
  await wait(page, 300);
  await page.keyboard.press('e');
  await wait(page, 600);
}

/** The game's own LAN server (`npm run lan`), started for the multiplayer shots. */
let lan;
async function lanServer(dist) {
  if (lan) return lan.base;
  const port = await freePort(),
    setupPort = await freePort();
  const proc = spawn('node', ['scripts/lan.mjs'], {
    cwd: root,
    // LAN_OUT_DIR is taken from the repo root; a party save of the shots' own.
    env: { ...process.env, LAN_PORT: String(port), LAN_SETUP_PORT: String(setupPort), LAN_OUT_DIR: relative(root, dist), LAN_PARTY_FILE: join(dist, 'party.json') },
    stdio: 'pipe',
  });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  for (let i = 0; !log.includes('Ctrl+C to stop'); i++) {
    if (proc.exitCode !== null || i > 150) throw new Error('The LAN server did not start:\n' + log);
    await new Promise((r) => setTimeout(r, 200));
  }
  lan = { proc, base: `https://localhost:${port}/`, kill: () => proc.kill() };
  return lan.base;
}

/** A player joining the lobby from a page of their own, as from an iPad. */
async function joinAs(ctx, name) {
  const base = await lanServer(ctx.dist);
  const page = await open(ctx.browser, base, { context: { ignoreHTTPSErrors: true } });
  await page.getByRole('button', { name: 'Join game' }).click();
  const lobby = page.locator('#lobby');
  await lobby.waitFor({ state: 'visible' });
  const field = lobby.getByRole('textbox', { name: 'Your name' });
  await field.fill(name);
  await field.press('Enter');
  await lobby.getByRole('list', { name: 'Players' }).getByText(name).waitFor();
  return page;
}

/** Shots that open their own pages. */
const ownPages = new Set(['ipad', 'lobby', 'friends']);

/** Each shot: a fresh page with the menu loaded, and the file it saves. */
const shots = {
  async downtown(page) {
    await play(page);
    await setSky(page, 16.5);
    await wait(page, 3000);
    await snap(page, 'downtown');
  },
  async drive(page) {
    await play(page);
    await setSky(page, 17.6);
    await board(page, 'mine');
    await page.keyboard.down('w');
    await wait(page, 4500);
    await snap(page, 'drive');
    await page.keyboard.up('w');
  },
  async rain(page) {
    await play(page);
    await setSky(page, 16.5, 'stormy');
    // Get in, let the ground soak up the rain, then drive off through it.
    await board(page, 'mine');
    await wait(page, 7000);
    await page.keyboard.down('w');
    await wait(page, 4500);
    await snap(page, 'rain');
    await page.keyboard.up('w');
  },
  async binoculars(page) {
    await play(page);
    await setSky(page, 16.2);
    await travel(page, 'Richardson Bay Airfield');
    // From the airfield's shore, across the water toward Mt. Tam through the binoculars.
    const top = await summit(page);
    await sim(
      page,
      (top) => {
        const { game, world } = window.simulator;
        const w = game.walker;
        // Walk out toward the mountain, past the parked airplanes, to the last dry ground.
        const d = Math.hypot(top.x - w.x, top.z - w.z);
        const ux = (top.x - w.x) / d,
          uz = (top.z - w.z) / d;
        let r = 0;
        for (let k = 10; k <= 200; k += 5) if (world.ground(w.x + ux * k, w.z + uz * k, 1e4).y > world.waterLevel + 0.5) r = k;
        game.travel({ x: w.x + ux * r, z: w.z + uz * r, yaw: Math.atan2(-ux, -uz) });
        const far = Math.hypot(top.x - w.x, top.z - w.z);
        game.toggleBinoculars();
        game.binoculars = 6;
        game.lookPitch = Math.atan2(top.h * 0.6 - w.y, far);
      },
      top,
    );
    await wait(page, 3000);
    await snap(page, 'binoculars');
  },
  async fly(page) {
    await play(page);
    await setSky(page, 17.3);
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'plane');
    await launch(page, 'plane', 260, 55);
    await wait(page, 3500);
    await snap(page, 'cessna-over-the-bay');
  },
  async hercules(page) {
    await play(page);
    await setSky(page, 16.8);
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'cargo');
    await launch(page, 'cargo', 450, 60);
    await sim(page, () => Object.assign(window.simulator.game.entry('cargo'), { rampDown: true, ramp: 1 }));
    // The lifted plane holds still until something wakes it, and E (which can't get out up
    // here) does. Then the chase camera settles behind the open ramp.
    await wait(page, 5000);
    await tap(page, 'e');
    await wait(page, 2400);
    await snap(page, 'c-130-ramp-open');
  },
  async parachute(page) {
    await play(page);
    await setSky(page, 16.8);
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'cargo');
    await launch(page, 'cargo', 450, 60);
    await sim(page, () => Object.assign(window.simulator.game.entry('cargo'), { rampDown: true, ramp: 1 }));
    await wait(page, 2000);
    // Jump out the back, then open the parachute.
    await sim(page, () => {
      const { game } = window.simulator;
      game.entry('cargo').physics.airborne = true;
      game.interact();
    });
    await wait(page, 2000);
    await tap(page, ' ');
    await wait(page, 3000);
    await snap(page, 'parachute');
  },
  async zombies(page) {
    await play(page);
    await setSky(page, 20.4);
    await travel(page, 'Old Railroad Grade');
    await sim(page, () => {
      const { game, monsters } = window.simulator;
      const w = game.walker;
      // Down the grade, past the redwood beside the arrival spot.
      w.yaw += 0.45;
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      monsters.addGroup('zombie', w.x + fx * 10, w.z + fz * 10, 5);
      monsters.addGroup('brute', w.x + fx * 16 + fz * 4, w.z + fz * 16 - fx * 4, 1);
      monsters.addGroup('slime', w.x + fx * 8 - fz * 4, w.z + fz * 8 + fx * 4, 1);
      monsters.addGroup('runner', w.x + fx * 13 - fz * 7, w.z + fz * 13 + fx * 7, 2);
      game.lookPitch = 0;
    });
    await page.keyboard.press('3');
    await page.mouse.down({ button: 'right' });
    await wait(page, 900);
    await snap(page, 'zombies-at-dusk');
    await page.mouse.up({ button: 'right' });
  },
  async dive(page) {
    await play(page);
    await setSky(page, 13);
    // Over the sunken sailboat, which lies on the deepest floor east of downtown.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const t = world.terrain;
      let best = { x: 0, z: 0, depth: -Infinity };
      for (let x = Math.max(t.minX, 0); x <= t.maxX; x += 25)
        for (let z = t.minZ; z <= t.maxZ; z += 25) {
          const depth = world.waterLevel - world.ground(x, z, world.waterLevel).y;
          if (depth > best.depth) best = { x, z, depth };
        }
      Object.assign(game.walker, { x: best.x + 5, z: best.z + 5, y: -1.25, yaw: Math.atan2(5, 5) });
    });
    await wait(page, 300);
    await page.keyboard.down('c');
    await wait(page, 8000);
    await page.keyboard.up('c');
    await sim(page, () => {
      window.simulator.game.lookPitch = -0.35;
    });
    await wait(page, 500);
    await snap(page, 'diving');
  },
  async police(page) {
    await play(page);
    await setSky(page, 20.1);
    await sim(page, () => {
      const { game } = window.simulator;
      const [a, b] = game.police.officers;
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      game.travel({ x: mid.x - Math.sin(a.yaw) * 4, z: mid.z - Math.cos(a.yaw) * 4, yaw: a.yaw + Math.PI });
    });
    await wait(page, 600);
    await board(page, 'police-0');
    await tap(page, 'l');
    await wait(page, 1500);
    await hideHud(page);
    // Just off the cruiser's nose, a little to one side.
    const view = await sim(page, () => {
      const { position: p, forward: f } = window.simulator.game.entry('police-0').physics.body;
      const a = Math.atan2(f.x, f.z) - 0.225;
      return { eye: [p.x + Math.sin(a) * 7.5, p.y + 2.2, p.z + Math.cos(a) * 7.5], at: [p.x, p.y + 0.6, p.z] };
    });
    await freeCam(page, view.eye, view.at);
    // The light bar takes turns, red then blue.
    await wait(page, 860);
    await snap(page, 'police-cruiser');
  },
  async mayor(page) {
    await play(page);
    await setSky(page, 11);
    await sim(page, () => {
      const { game, story } = window.simulator;
      const m = story.map.characters.mayor;
      Object.assign(game.walker, { x: m.x + 2.2, z: m.z + 0.6 });
    });
    await wait(page, 600);
    await page.keyboard.press('e');
    await wait(page, 600);
    await snap(page, 'mayor-rosa');
  },
  async map(page) {
    await play(page);
    await page.keyboard.press('Tab');
    await wait(page, 1200);
    await snap(page, 'big-map');
  },
  async garage(page) {
    await play(page);
    await setSky(page, 15);
    // The Trail pickup, parked on the first garage's pad.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const g = game.garages[0];
      game.travel({ x: g.x + 8, z: g.z, yaw: 0 });
      const e = game.entry('pickup');
      e.physics.place(world, g.x, g.z, g.yaw);
      e.physics.body.wake();
      Object.assign(game.walker, game.entryPoint('pickup', -1));
      game.interact();
    });
    await page.locator('#garage').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Rocket pod').check();
    await page.getByLabel('Ram plate').check();
    await wait(page, 800);
    await snap(page, 'garage');
  },
  async aerial(page) {
    await play(page);
    await setSky(page, 14.5);
    await hideHud(page);
    // High over the bay side of downtown, looking up the valley to Mt. Tam.
    const top = await summit(page);
    const start = await sim(page, () => window.simulator.world.places.start);
    const dx = start.x - top.x,
      dz = start.z - top.z,
      l = Math.hypot(dx, dz);
    await freeCam(page, [start.x + (dx / l) * 900, 420, start.z + (dz / l) * 900], [top.x, top.h * 0.6, top.z]);
    await wait(page, 5000);
    await snap(page, 'mill-valley-from-above');
  },
  async night(page) {
    await play(page);
    await setSky(page, 22.5);
    await hideHud(page);
    // High over the houses north of downtown, looking south over the town's lights to the
    // Milky Way, its core low in the south late at night, with the moon off to the east.
    const view = await sim(page, () => {
      const { world, game, app } = window.simulator;
      const s = world.places.start;
      const ex = s.x - 120,
        ez = s.z - 300;
      game.travel({ x: ex, z: ez, yaw: 0 });
      // The story's yellow objective beacon would stand in the middle of the view.
      app.on('update', () => {
        const beacon = app.root.findByName('Objective beacon');
        if (beacon) beacon.enabled = false;
      });
      const y = world.ground(ex, ez, 900).y + 70;
      return { eye: [ex, y, ez], at: [s.x + 60, y + 50, s.z + 800] };
    });
    await wait(page, 4000);
    await freeCam(page, view.eye, view.at);
    await wait(page, 3000);
    await snap(page, 'night-over-mill-valley');
  },
  async stinson(page) {
    await play(page);
    await setSky(page, 18.2);
    await hideHud(page);
    // Find Stinson Beach's shoreline toward the open sea, and stand the player there so the
    // ocean and the detailed ground are drawn around the camera.
    const view = await sim(page, () => {
      const { world, game } = window.simulator;
      const town = world.places.towns.find((t) => /Stinson/.test(t.name)) ?? world.places.towns[0];
      const depthAt = (x, z) => world.waterLevel - world.ground(x, z, world.waterLevel).y;
      let sea = { a: 0, depth: -Infinity };
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 36) {
        const depth = depthAt(town.x + Math.sin(a) * 600, town.z + Math.cos(a) * 600);
        if (depth > sea.depth) sea = { a, depth };
      }
      const sx = Math.sin(sea.a),
        sz = Math.cos(sea.a);
      let r = 0;
      while (r < 1500 && world.ground(town.x + sx * r, town.z + sz * r, 50).y >= world.waterLevel) r += 5;
      const shore = { x: town.x + sx * r, z: town.z + sz * r };
      // Along the beach to one side, looking out past the breakers.
      const ex = shore.x - sx * 60 + sz * 90,
        ez = shore.z - sz * 60 - sx * 90;
      game.travel({ x: ex, z: ez, yaw: 0 });
      return { eye: [ex, world.ground(ex, ez, 200).y + 14, ez], at: [shore.x + sx * 120 - sz * 60, 0, shore.z + sz * 120 + sx * 60] };
    });
    await wait(page, 4000);
    await freeCam(page, view.eye, view.at);
    await wait(page, 3000);
    await snap(page, 'stinson-beach-surf');
  },
  async eyeblast(page) {
    await playAs(page, /Eyeblast/);
    await setSky(page, 18.3);
    await wait(page, 1500);
    // Someone on the sidewalk 5 m ahead, in line with the over-the-shoulder crosshair.
    await sim(page, () => {
      const { game, traffic } = window.simulator;
      const w = game.walker;
      const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
      p.pace = 0.0001;
      const yaw = p.yaw;
      Object.assign(w, { x: p.x + Math.sin(yaw) * 5 - Math.cos(yaw) * 0.6, z: p.z + Math.cos(yaw) * 5 + Math.sin(yaw) * 0.6, y: p.y, yaw });
      game.lookPitch = -0.1;
    });
    await wait(page, 400);
    await page.mouse.down();
    await wait(page, 300);
    await hideHud(page);
    // From the side, so the beam crosses the picture: off his right shoulder, a little ahead.
    const view = await sim(page, () => {
      const { game, app } = window.simulator;
      const w = game.walker;
      // The story's yellow objective beacon would stand in the middle of the view.
      app.on('update', () => {
        const beacon = app.root.findByName('Objective beacon');
        if (beacon) beacon.enabled = false;
      });
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      return { eye: [w.x + fx * 2.5 - fz * 4.5, w.y + 2.1, w.z + fz * 2.5 + fx * 4.5], at: [w.x + fx * 3, w.y + 1.3, w.z + fz * 3] };
    });
    await freeCam(page, view.eye, view.at);
    await wait(page, 300);
    await snap(page, 'eyeblast-eye-beam');
    await page.mouse.up();
  },
  async webshot(page) {
    await playAs(page, /Webshot/);
    await setSky(page, 16.5);
    await wait(page, 1500);
    // Out on Miller Avenue ahead of the Maluch, facing down the street: look up and hold to
    // swing, then look ahead down the street mid-swing.
    await sim(page, () => {
      const { game } = window.simulator;
      const { position: p, forward: f } = game.entry('mine').physics.body;
      Object.assign(game.walker, { x: p.x + f.x * 10, z: p.z + f.z * 10, yaw: Math.atan2(-f.x, -f.z) });
      game.lookPitch = 0.5;
    });
    await wait(page, 300);
    await page.mouse.down();
    await wait(page, 1300);
    await sim(page, () => {
      window.simulator.game.lookPitch = 0.05;
    });
    await wait(page, 300);
    await snap(page, 'webshot-swinging');
    await page.mouse.up();
  },
  async steelsuit(page) {
    await playAs(page, /Steelsuit/);
    await setSky(page, 17.4);
    await wait(page, 1500);
    // Jump, Space again to fly, climb over the rooftops, then cruise along looking down on town.
    await tap(page, ' ');
    await wait(page, 150);
    await page.keyboard.down(' ');
    await wait(page, 2600);
    await page.keyboard.up(' ');
    await sim(page, () => {
      window.simulator.game.lookPitch = -0.25;
    });
    await page.keyboard.down('w');
    await wait(page, 1800);
    await snap(page, 'steelsuit-flying');
    await page.keyboard.up('w');
  },
  async hangreen(page) {
    await playAs(page, /Mr. Hangreen/);
    await setSky(page, 15.5);
    await wait(page, 1500);
    // Step up to the Maluch's side and lift it over his head.
    const at = await sim(page, () => {
      const { game } = window.simulator;
      const b = game.entry('mine').physics.body;
      const p = b.position,
        f = b.forward;
      // Beside the car's middle, facing it.
      const sx = f.z,
        sz = -f.x;
      Object.assign(game.walker, { x: p.x + sx * 2.4, z: p.z + sz * 2.4, yaw: Math.atan2(sx, sz) });
      game.lookPitch = 0;
      return { x: p.x + sx * 2.4, z: p.z + sz * 2.4, sx, sz, fx: f.x, fz: f.z };
    });
    await wait(page, 300);
    await page.keyboard.press('3');
    await wait(page, 300);
    await page.mouse.down();
    await wait(page, 120);
    await page.mouse.up();
    await wait(page, 900);
    await hideHud(page);
    // In front of him and off to one side, low, looking up at the car over his head.
    const view = await sim(
      page,
      (at) => {
        const { game } = window.simulator;
        const w = game.walker;
        return { eye: [w.x + at.sx * 6.5 + at.fx * 3.5, w.y + 1.4, w.z + at.sz * 6.5 + at.fz * 3.5], at: [w.x, w.y + 2.6, w.z] };
      },
      at,
    );
    await freeCam(page, view.eye, view.at);
    await wait(page, 600);
    await snap(page, 'hangreen-lifting-a-car');
  },
  async tank(page) {
    await play(page);
    await setSky(page, 17.2);
    await boardAtBase(page, 'base-tank-0');
    // Swing the turret round to the middle Humvee down the row, then fire.
    await sim(page, () => {
      const { game } = window.simulator;
      const t = game.entry('base-tank-0').physics.body;
      const h = game.entry('base-humvee-1').physics.body.position;
      const f = t.forward;
      game.lookYaw = Math.atan2(-(h.x - t.position.x), -(h.z - t.position.z)) - Math.atan2(-f.x, -f.z);
      game.lookPitch = -0.08;
    });
    await wait(page, 4500);
    await page.mouse.down();
    await wait(page, 60);
    await page.mouse.up();
    await wait(page, 350);
    await snap(page, 'tank-firing');
  },
  async f16(page) {
    await play(page);
    await setSky(page, 17.6);
    await boardAtBase(page, 'base-f16-0');
    await launch(page, 'base-f16-0', 170, 110);
    // Gear up, and let it fly.
    await sim(page, () => {
      const p = window.simulator.game.entry('base-f16-0').physics;
      Object.assign(p, { gearDown: false, gear: 0 });
      p.body.wake();
    });
    await wait(page, 1600);
    await snap(page, 'f-16-over-bolinas');
  },
  async creator(page) {
    await page.getByRole('tab', { name: 'You' }).click();
    await page.getByRole('button', { name: 'Character' }).click();
    await wait(page, 1500);
    await snap(page, 'character-creator');
  },
  async menu(page) {
    await wait(page, 1500);
    await snap(page, 'start-menu');
  },
  async heroes(page) {
    await page.getByRole('tab', { name: 'You' }).click();
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.addStyleTag({ content: '::-webkit-scrollbar { display: none }' });
    await wait(page, 1200);
    await snap(page, 'hero-picker');
  },
  async fire(page) {
    await play(page);
    await setSky(page, 18.4);
    await agree(page, 'ruiz', "Let's roll!");
    await getIn(page, 'fire-engine');
    await tap(page, 'l');
    await hideBeacon(page);
    // Parked short of the fire, facing it, from the side with the fewest redwood trunks in the
    // way of the water and of the camera (behind the truck and off to one side).
    const shot = await sim(page, () => {
      const { game, activities, forest } = window.simulator;
      const fire = activities.objective(game).target;
      const trunks = forest.trunks(fire.x, fire.z, 50);
      const near = (a, b) =>
        trunks.filter((t) => {
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const k = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (t.z - a.z) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(a.x + dx * k - t.x, a.z + dz * k - t.z) < t.radius + 2;
        }).length;
      let best = null;
      for (let i = 0; i < 16; i++) {
        const yaw = (i / 16) * Math.PI * 2;
        const dx = Math.sin(yaw),
          dz = Math.cos(yaw);
        const truck = { x: fire.x + dx * 26, z: fire.z + dz * 26 };
        const eye = { x: fire.x + dx * 38 + dz * 8, z: fire.z + dz * 38 - dx * 8 };
        const score = near(truck, fire) * 3 + near(eye, truck) + near(eye, fire);
        if (!best || score < best.score) best = { score, yaw, truck, eye };
      }
      game.car.place(game.world, best.truck.x, best.truck.z, best.yaw);
      game.lookYaw = 0;
      game.lookPitch = 0.08;
      return { fire, ...best };
    });
    await wait(page, 2500);
    await page.mouse.down();
    await wait(page, 3000);
    await hideHud(page);
    // Behind the truck and off to one side, the stream arcing over to the flames.
    const view = await sim(
      page,
      (s) => {
        const { world } = window.simulator;
        const g = (p) => world.ground(p.x, p.z, 200).y;
        const mx = (s.truck.x + s.fire.x) / 2,
          mz = (s.truck.z + s.fire.z) / 2;
        return { eye: [s.eye.x, g(s.eye) + 5.5, s.eye.z], at: [mx, g({ x: mx, z: mz }) + 1.5, mz] };
      },
      shot,
    );
    await freeCam(page, view.eye, view.at);
    await wait(page, 800);
    await snap(page, 'fire-engine-at-a-brush-fire');
    await page.mouse.up();
  },
  async taxi(page) {
    await play(page);
    await setSky(page, 10.5);
    await agree(page, 'lou', "Let's roll!");
    // Into the sedan, pulled up at the fare's curb, and off toward the drop-off.
    await sim(page, () => {
      const { game } = window.simulator;
      const w = game.walker;
      const car = game.vehicles
        .filter((v) => v.spec.kind === 'car' && !v.spec.bike && v.spec.seats > 1 && !v.spec.armed)
        .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0];
      Object.assign(w, game.entryPoint(car.id, -1));
    });
    await wait(page, 300);
    await page.keyboard.press('e');
    await wait(page, 600);
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const fare = activities.objective(game).target;
      game.car.place(game.world, fare.x, fare.z, 0);
    });
    await wait(page, 1500);
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const to = activities.objective(game).target;
      const at = game.car.body.position;
      game.car.place(game.world, at.x, at.z, Math.atan2(-(to.x - at.x), -(to.z - at.z)));
    });
    await wait(page, 1500);
    await snap(page, 'taxi-fare');
  },
  async bus(page) {
    await play(page);
    await setSky(page, 8.2);
    // Beside the school bus, wherever it is in traffic, then follow it from the curb ahead.
    await sim(page, () => {
      const { game, traffic } = window.simulator;
      const bus = traffic.cars.find((c) => c.style === 'schoolBus');
      game.travel({ x: bus.x + 20, z: bus.z + 20, yaw: 0 });
      window.shotBus = bus;
    });
    await wait(page, 2500);
    await hideHud(page);
    await hideBeacon(page);
    await followCam(
      page,
      `() => {
        const b = window.shotBus, { world } = window.simulator;
        const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
        const ex = b.x + fx * 13 + fz * 6, ez = b.z + fz * 13 - fx * 6;
        return { eye: [ex, Math.max(world.ground(ex, ez, 200).y, b.y) + 2.2, ez], at: [b.x + fx * 2, b.y + 1.6, b.z + fz * 2] };
      }`,
    );
    await wait(page, 1200);
    await snap(page, 'school-bus');
  },
  async ac130(page) {
    await play(page);
    await setSky(page, 17.8);
    await travel(page, 'Bolinas Mesa Air Base');
    const base = await sim(page, () => ({ x: window.simulator.game.walker.x, z: window.simulator.game.walker.z }));
    await getIn(page, 'base-spooky');
    // 900 m up at 90 m/s, 1.3 km off the base with it to the left.
    await sim(
      page,
      (base) => {
        const { game, world } = window.simulator;
        const b = game.plane.body;
        const f = b.forward;
        const r = 1320;
        const x = base.x - f.z * r,
          z = base.z + f.x * r;
        b.position = new b.position.constructor(x, world.ground(base.x, base.z, 500).y + 900, z);
        b.velocity = f.scale(90);
        b.wake();
      },
      base,
    );
    // From the chase camera as it flies on.
    await wait(page, 2500);
    await snap(page, 'ac-130-spooky');
  },
  async speedboat(page) {
    await play(page);
    await setSky(page, 16.8);
    await travel(page, 'Richardson Bay Marina');
    const id = await sim(page, () => {
      const { game } = window.simulator;
      const w = game.walker;
      return game.vehicles
        .filter((v) => v.spec.name === 'Speedboat')
        .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0].id;
    });
    await getIn(page, id);
    await page.keyboard.down('w');
    await wait(page, 7000);
    await snap(page, 'speedboat');
    await page.keyboard.up('w');
  },
  async apache(page) {
    await play(page);
    await setSky(page, 17.5);
    await boardAtBase(page, 'base-apache-0');
    await launch(page, 'base-apache-0', 90, 35);
    await wait(page, 1500);
    await snap(page, 'apache-over-the-mesa');
  },
  async seaplane(page) {
    await play(page);
    await setSky(page, 9.5);
    await travel(page, 'Seaplane base');
    await getIn(page, 'beaver');
    // Full throttle across the water, up on the floats.
    await page.keyboard.down('w');
    await wait(page, 2000);
    await page.keyboard.up('w');
    await wait(page, 10000);
    await hideHud(page);
    await wait(page, 300);
    await snap(page, 'seaplane-taking-off');
  },
  async wolfclaw(page) {
    await playAs(page, /Wolfclaw/);
    await setSky(page, 17);
    await wait(page, 1500);
    // Someone 1.6 m ahead on the sidewalk, held still.
    await sim(page, () => {
      const { game, traffic } = window.simulator;
      const w = game.walker;
      const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
      p.pace = 0.0001;
      const yaw = p.yaw;
      Object.assign(w, { x: p.x + Math.sin(yaw) * 1.6, z: p.z + Math.cos(yaw) * 1.6, y: p.y, yaw });
      game.lookPitch = 0;
    });
    await page.keyboard.press('1');
    await wait(page, 600);
    await hideHud(page);
    const view = await sim(page, () => {
      const { game, app } = window.simulator;
      app.on('update', () => {
        const beacon = app.root.findByName('Objective beacon');
        if (beacon) beacon.enabled = false;
      });
      const w = game.walker;
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      return { eye: [w.x + fx * 1.2 - fz * 3.6, w.y + 1.5, w.z + fz * 1.2 + fx * 3.6], at: [w.x + fx * 0.9, w.y + 1.1, w.z + fz * 0.9] };
    });
    await freeCam(page, view.eye, view.at);
    await page.mouse.down();
    await wait(page, 130);
    await snap(page, 'wolfclaw-claws');
    await page.mouse.up();
  },
  async billionaire(page) {
    await playAs(page, /Brooding Benevolent Billionaire/);
    await setSky(page, 19.2);
    await wait(page, 1500);
    // 60 m up over downtown, cape open, gliding down Miller Avenue.
    await sim(page, () => {
      const { game } = window.simulator;
      const w = game.walker;
      const { forward: f } = game.entry('mine').physics.body;
      const yaw = Math.atan2(-f.x, -f.z);
      Object.assign(w, { y: w.y + 60, yaw, vy: 0, airborne: true, glide: { vx: -Math.sin(yaw) * 12, vz: -Math.cos(yaw) * 12, time: 0 } });
      game.lookPitch = -0.3;
    });
    await wait(page, 1500);
    await snap(page, 'billionaire-gliding');
  },
  async trial(page) {
    await play(page);
    await setSky(page, 15);
    // The Maluch stopped in the Miller Avenue Sprint's start arch: the countdown begins.
    await board(page, 'mine');
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const s = activities.map.trials[0].start;
      game.car.place(game.world, s.x - s.dx * 6, s.z - s.dz * 6, Math.atan2(-s.dx, -s.dz));
    });
    await wait(page, 2200);
    await snap(page, 'time-trial');
  },
  async journal(page) {
    await play(page);
    await setSky(page, 13);
    // A few evenings' play: partway through the story, some medals, errands and photos.
    await sim(page, () => {
      const { story, activities } = window.simulator;
      const { map } = activities;
      Object.assign(story.progress, {
        step: 'defend',
        sightings: [0, 1, 2],
        items: { goo: 0, firstAid: 2 },
        acorns: [0, 2, 3, 5, 8, 11, 14],
        found: story.map.discoveries.slice(0, 23).map((d) => d.id),
      });
      const p = activities.progress;
      p.trials[map.trials[0].id] = { best: 38.4, medal: 'gold' };
      p.trials[map.trials[1].id] = { best: 96.1, medal: 'silver' };
      p.trials[map.trials[3].id] = { best: 141.7, medal: 'bronze' };
      p.rescues = 3;
      Object.assign(p.pizzas, { delivered: 9, stars: 22, bestShift: 5 });
      Object.assign(p.taxi, { runs: 6, stars: 14, bestShift: 5 });
      Object.assign(p.fires, { runs: 2, stars: 5, bestShift: 2 });
      Object.assign(p.tours, { runs: 1, stars: 3, bestShift: 1 });
      p.missions.getaway = 2;
      p.photos.push(...map.photos.slice(0, 7).map((s) => s.id));
    });
    await wait(page, 800);
    await page.keyboard.press('j');
    await wait(page, 800);
    await snap(page, 'journal');
  },
  async ipad(_, ctx) {
    // An iPad Air in landscape: touch controls laid out for thumbs.
    const page = await open(ctx.browser, ctx.url, { context: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true }, query: '&input=touch' });
    await page.getByRole('button', { name: 'Play' }).tap();
    await page.locator('#hud').waitFor({ state: 'visible' });
    await setSky(page, 16);
    await wait(page, 2500);
    await snap(page, 'ipad-touch-controls');
  },
  async lobby(_, ctx) {
    const dad = await joinAs(ctx, 'Dad');
    const sam = await joinAs(ctx, 'Sam');
    await dad.getByRole('combobox', { name: 'Game type' }).selectOption('ctf');
    await sam.getByRole('textbox', { name: 'Message' }).fill('ready when you are');
    await sam.getByRole('textbox', { name: 'Message' }).press('Enter');
    await sam.getByRole('button', { name: 'Ready' }).click();
    await dad.bringToFront();
    await wait(dad, 1000);
    await snap(dad, 'lobby');
  },
  async friends(_, ctx) {
    // Mom plays as Webshot; Ben goes to her from the lobby and lands just behind her.
    const mom = await joinAs(ctx, 'Mom');
    const ben = await joinAs(ctx, 'Ben');
    await mom.bringToFront();
    await mom.getByRole('button', { name: 'Back' }).click();
    await playAs(mom, /Webshot/);
    await setSky(mom, 17);
    await wait(mom, 2000);
    await ben.bringToFront();
    await ben.getByRole('button', { name: 'Go to Mom' }).click();
    await ben.locator('#hud').waitFor({ state: 'visible' });
    await wait(ben, 3000);
    await snap(ben, 'playing-together');
  },
};

const unknown = only.filter((name) => !(name in shots));
if (unknown.length) {
  console.error(`Unknown shot: ${unknown.join(', ')}. The shots are: ${Object.keys(shots).join(', ')}.`);
  process.exit(1);
}

/** A free TCP port on this machine. */
function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** Starts `vite preview` and resolves once it's answering. */
async function preview(dist, port) {
  const server = spawn(vite, ['preview', '--outDir', dist, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('vite preview stopped');
    try {
      if ((await fetch(url)).ok) return { server, url };
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill();
  throw new Error('vite preview did not start');
}

/**
 * A fresh page on the game at high quality, with the menu loaded. `context` adds browser
 * context options (a touch screen's size), and `query` more URL options.
 */
async function open(browser, url, { context: options = {}, query = '' } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
  page.on('crash', () => console.log('  the page crashed'));
  // Stand in for pointer lock, so Play works without a real mouse capture.
  await page.addInitScript(() => {
    let captured = null;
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
  await page.goto(`${url}?quality=high${query}`);
  await page.waitForFunction(() => document.querySelector('#play') && !document.querySelector('#play').disabled, null, { timeout: 120_000 });
  return page;
}

const dist = mkdtempSync(join(tmpdir(), 'anything-simulator-shots-'));
let server;
let browser;
let failed = 0;
try {
  console.log('Building the game…');
  const build = spawnSync(vite, ['build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) throw new Error('vite build failed');
  const started = await preview(dist, await freePort());
  server = started.server;
  const { url } = started;
  mkdirSync(out, { recursive: true });
  browser = await chromium.launch({ headless: false, args: process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--ignore-gpu-blocklist'] });
  const ctx = { browser, url, dist };
  for (const [name, run] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    console.log(name);
    // A shot that opens its own pages (a touch screen, players over the LAN) gets none.
    const page = ownPages.has(name) ? null : await open(browser, url);
    try {
      await run(page, ctx);
    } catch (e) {
      failed++;
      console.log(`  failed: ${e.message}`);
    }
    await page?.context().close();
    for (const context of browser.contexts()) await context.close();
  }
} finally {
  // The servers first: closing a browser that had LAN pages open can hang.
  server?.kill();
  lan?.kill();
  await Promise.race([browser?.close(), new Promise((r) => setTimeout(r, 10_000))]);
  rmSync(dist, { recursive: true, force: true });
}
if (failed) console.error(`${failed} shot(s) failed.`);
// Exit even if a closed page left something holding the event loop open.
process.exit(failed ? 1 : 0);
