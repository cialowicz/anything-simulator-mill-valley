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
import { dirname, join, resolve } from 'node:path';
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
    await page.getByRole('button', { name: 'Character' }).click();
    await wait(page, 1500);
    await snap(page, 'character-creator');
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

async function open(browser, url) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale });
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
  await page.goto(`${url}?quality=high`);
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
  for (const [name, run] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    console.log(name);
    const page = await open(browser, url);
    try {
      await run(page);
    } catch (e) {
      failed++;
      console.log(`  failed: ${e.message}`);
    }
    await page.context().close();
  }
} finally {
  await browser?.close();
  server?.kill();
  rmSync(dist, { recursive: true, force: true });
}
if (failed) {
  console.error(`${failed} shot(s) failed.`);
  process.exit(1);
}
