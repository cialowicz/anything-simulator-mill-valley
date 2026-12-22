import { expect, test } from '@playwright/test';
import { gunOf, modelIds, specs, type ModelId } from '../../src/gameplay/vehicles';
import { vehicleModel } from '../../src/world/models/vehicles';
import { closerFit, things } from '../fixtures/vehicles/sheets';
import { advanceTime, skipDrawing, startPlaying } from './controls';

test('every vehicle uploads its fitted default mesh and keeps its moving parts', async ({ page, browserName }) => {
  test.setTimeout(90000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate((ids) => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    for (const [i, model] of ids.entries()) game.parkExtra({ id: 'comparison-' + model, model, x: 100 + i * 50, z: 100, yaw: 0 });
  }, modelIds);
  await advanceTime(page, 100);
  const meshes = await page.evaluate((ids) => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    return ids.map((id) => {
      const root = app.root.find((e) => e.name === id && e.children.some((c) => c.name === 'Body')).at(-1);
      if (!root) throw Error('Missing rig ' + id);
      const entity = root.children.find((c) => c.name === 'Body') as import('playcanvas').Entity;
      const p: number[] = [];
      entity.render!.meshInstances[0].mesh!.getPositions(p);
      const colors: number[] = [];
      if (id === 'md500') entity.render!.meshInstances[0].mesh!.getColors(colors);
      const bits = new Uint32Array(new Float32Array(p).buffer);
      return {
        id,
        hash: bits.reduce((h, n) => Math.imul(h ^ n, 16777619), 0),
        count: p.length,
        bodyDraws: entity.render!.meshInstances.length,
        glass: colors.filter((alpha, i) => i % 4 === 3 && alpha < 128).length,
        wheels: root.children.filter((c) => c.name === 'Wheel').length,
        children: root.children.map((c) => c.name),
        legs: root.find((e) => e.name === 'Reindeer leg').length,
        // The team hangs in its chain of links (specs/48-seasons.md#the-sleigh).
        deer: root.find((e) => e.name === 'Reindeer' && e.parent?.name === 'Team link').length,
        links: root.find((e) => e.name === 'Team link').length,
      };
    });
  }, modelIds);
  // The bubble must carry the seat cutout flag all the way to the GPU.
  expect(meshes.find((m) => m.id === 'md500')!.glass).toBeGreaterThan(100);
  for (const id of ['sedan', 'pickup', 'maluch']) {
    const car = meshes.find(m => m.id === id)!;
    expect(car.bodyDraws, id + ' including the front reflectors').toBe(1);
    expect(car.count / 9).toBeLessThan(1800);
  }
  for (const { id, hash, count, wheels, deer, links, children, legs } of meshes) {
    const m = vehicleModel(specs[id]);
    const bits = new Uint32Array(new Float32Array(m.body.positions).buffer);
    expect(count, id).toBe(bits.length);
    expect(hash, id).toBe(bits.reduce((h, n) => Math.imul(h ^ n, 16777619), 0));
    expect(wheels, id).toBe(m.hiddenWheels ? 0 : m.wheels.length);
    expect(deer, id).toBe(id === 'sleigh' ? 8 : 0);
    expect(legs, id).toBe(deer * 4);
    expect(links, id).toBe(deer / 2);
    for (const [name, expected] of Object.entries({
      Propeller: m.propellers?.hubs.length ?? Number(!!m.propeller),
      'Gear leg': m.gear?.length ?? 0,
      rotor: Number(!!m.rotor),
      tailRotor: Number(!!m.tailRotor),
      Ramp: Number(!!m.ramp),
      Mainsail: Number(!!m.sails),
      Jib: Number(!!m.sails),
      Turret: Number(!!m.turret),
      Lamps: Number(!!m.lamps?.vertexCount),
    })) expect(children.filter((child) => child === name), id + ' ' + name).toHaveLength(expected);
  }
});

test('cars refitted closer to their sheets are drawn in the game at their real length and height', async ({ page, browserName }) => {
  test.setTimeout(90000);
  // Cars only. Aircraft are measured with their spinners in the unit tests: here the body alone
  // counts. Boats carry outboards, drives and swim platforms past their hulls, and a jet ski's
  // height is its rider's head; a helicopter's height is to its rotor, the sleigh's and the
  // snowmobile's to their sack and flag: the unit suite checks those against each spec.
  // A bike's body is its frame alone, shorter than tire to tire: the unit suite measures bikes whole.
  const cars = (Object.keys(closerFit) as ModelId[]).filter((id) => specs[id].kind !== 'plane' && specs[id].kind !== 'boat' && !things.has(id) && !('bike' in specs[id]));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate((ids) => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    for (const [i, model] of ids.entries()) game.parkExtra({ id: 'closer-' + model, model, x: 100 + i * 50, z: 160, yaw: 0 });
  }, cars);
  await advanceTime(page, 100);
  const extents = await page.evaluate((ids) => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    return ids.map((id) => {
      const root = app.root.find((e) => e.name === id && e.children.some((c) => c.name === 'Body')).at(-1);
      if (!root) throw Error('Missing rig ' + id);
      const p: number[] = [];
      (root.children.find((c) => c.name === 'Body') as import('playcanvas').Entity).render!.meshInstances[0].mesh!.getPositions(p);
      const ys = p.filter((_, i) => i % 3 === 1),
        zs = p.filter((_, i) => i % 3 === 2);
      return { id, length: Math.max(...zs) - Math.min(...zs), height: Math.max(...ys) };
    });
  }, cars);
  for (const { id, length, height } of extents) {
    expect(length, id).toBeGreaterThan(specs[id].length * 0.97);
    expect(length, id).toBeLessThan(specs[id].length * 1.02);
    // A turret's own entity can carry what stands above the body (a pumper's monitor; the unit test measures it).
    if (!gunOf(specs[id])) expect(height, id).toBeCloseTo(specs[id].height, 1);
  }
});

test('engine, rotor spool and collective change the sweep in the original aircraft draws', async ({ page, browserName }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('console', m => {
    if (m.type() === 'error' && /shader|GLSL|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  const ids = ['plane', 'tanker', 'spooky', 'md500', 'gyro'] as const;
  type Sim = {
    app: import('playcanvas').AppBase;
    game: import('../../src/gameplay/simulation').Simulation;
    vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  };
  await page.evaluate(models => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    models.forEach((model, i) => game.parkExtra({ id: 'spin-' + model, model, x: 100 + 50 * i, z: 100, yaw: 0 }));
  }, ids);
  await advanceTime(page, 100);
  const frames = await page.evaluate(models => {
    const { vehicles, app } = (window as unknown as { simulator: Sim }).simulator;
    return models.map(id => {
      const actor = vehicles.get('spin-' + id)!;
      const p = actor.entry.physics as import('../../src/physics/helicopter').Helicopter;
      const parts = actor.root.children.filter(e => ['Propeller', 'rotor', 'tailRotor'].includes(e.name)) as import('playcanvas').Entity[];
      const pose = (speed: number, pitch: number) => {
        p.engine = speed;
        if ('rotor' in p) p.rotor = speed;
        if (id === 'md500') p.command.collective = pitch;
        actor.update(0);
        if (speed === 1 && pitch === 0) {
          // Compile the moving material and exercise the active draw, too.
          const camera = app.root.findByName('Camera')!;
          actor.root.enabled = true;
          actor.root.setPosition(0, 1000, 0);
          camera.setPosition(4, 1005, -10);
          camera.lookAt(0, 1002, 0);
          app.render();
        }
        return parts.map(e => {
          const draws = e.render!.meshInstances;
          const param = draws[0].getParameter('uBladeSweep') as { data: Float32Array } | undefined;
          return { name: e.name, mesh: draws[0].mesh!.id, amount: param?.data[3] ?? 0, draws: draws.length };
        });
      };
      return { id, rest: pose(0, 0), slow: pose(0.3, 0), fast: pose(1, 0), lifted: pose(1, 1), back: pose(0, 0) };
    });
  }, ids);
  expect(errors).toEqual([]);
  for (const f of frames) {
    const hercules = f.id === 'tanker' || f.id === 'spooky';
    expect(f.rest).toHaveLength(f.id === 'plane' ? 1 : hercules ? 4 : 2);
    expect(f.back).toEqual(f.rest);
    for (const [i, part] of f.fast.entries()) {
      expect(part.draws).toBe(1);
      expect(f.rest[i].amount).toBe(0);
      expect(f.slow[i].amount).toBeGreaterThan(0);
      expect(part.amount).toBeGreaterThan(f.slow[i].amount);
      expect(part.mesh).not.toBe(f.rest[i].mesh);
      expect(part.mesh).toBe(f.slow[i].mesh);
      if (f.id === 'md500') expect(f.lifted[i].amount).toBeGreaterThan(part.amount);
    }
    if (hercules) expect(new Set(f.fast.map(p => p.mesh)).size).toBe(1);
  }
});

test('a car with a detailed body swaps to it up close on High, dents and all, and not from its seat', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /compile|shader|link/i.test(m.text())) errors.push(m.text());
  });
  type Sim = { app: import('playcanvas').AppBase; game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  /** How many triangles the Golf's body and wheels draw, and how far its body reaches at the front left corner. */
  const drawn = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      const root = app.root.find((e) => e.name.startsWith('hatchback') && e.children.some((c) => c.name === 'Body')).find((e) => (e as import('playcanvas').Entity).getPosition().distance(app.root.findByName('Camera')!.getPosition()) < 60) as import('playcanvas').Entity;
      const mesh = (e: import('playcanvas').GraphNode) => (e as import('playcanvas').Entity).render!.meshInstances[0].mesh;
      const p: number[] = [];
      mesh(root.findByName('Body')!)!.getPositions(p);
      let reach = 0;
      for (let i = 0; i < p.length; i += 3) if (p[i + 2] < -1.4) reach = Math.max(reach, p[i]);
      return { body: p.length / 9, wheel: mesh(root.findByName('Wheel')!.children[0])!.primitive[0].count / 3, reach };
    });
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const golf = game.entry('hatchback')!,
      { x, z } = game.walker;
    (golf.physics as import('../../src/physics/car').Car).place(world, x + 1.9, z, 0);
  });
  await advanceTime(page, 600);
  const close = await drawn();
  expect(close.body).toBeGreaterThan(3000);
  expect(close.wheel).toBeGreaterThan(400);
  // Dented the same as the plain body.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('hatchback')!.dents.push({ point: [0.8, 0.6, -1.5], normal: [-1, 0, 0], depth: 0.25 }));
  await advanceTime(page, 200);
  expect((await drawn()).reach).toBeLessThan(close.reach - 0.02);
  // From its own seat, the plain one, which the cabin's trim is fitted to.
  await page.keyboard.press('e');
  await advanceTime(page, 400);
  const seen = () => page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { mode: game.mode, first: game.firstPerson };
  });
  expect((await seen()).mode).toBe('hatchback');
  for (let k = 0; k < 4 && !(await seen()).first; k++) {
    await page.keyboard.press('v');
    await advanceTime(page, 100);
  }
  expect((await seen()).first).toBe(true);
  expect((await drawn()).body).toBeLessThan(1800);
  for (let k = 0; k < 4 && (await seen()).first; k++) {
    await page.keyboard.press('v');
    await advanceTime(page, 100);
  }
  await advanceTime(page, 600);
  expect((await drawn()).body).toBeGreaterThan(3000);
  await page.keyboard.press('e');
  await advanceTime(page, 400);
  // Far off, the plain one, dented too.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const { x, z } = game.walker;
    (game.entry('hatchback')!.physics as import('../../src/physics/car').Car).place(world, x + 40, z, 0);
  });
  await advanceTime(page, 600);
  const far = await drawn();
  expect(far.body).toBeLessThan(1800);
  expect(far.reach).toBeLessThan(0.84);
  expect(errors).toEqual([]);
});

for (const quality of ['low', 'medium', 'high']) test(`the rally cars, the police car and the pickup wear their detailed bodies up close and plain ones far off, on ${quality}`, async ({ page, browserName }) => {
  test.setTimeout(120_000);
  type Sim = { app: import('playcanvas').AppBase; game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  await startPlaying(page, browserName, `?quality=${quality}&traffic=off`);
  /** Stands one car of each style `away` meters off, and counts the triangles its body draws. */
  const at = async (away: number) => {
    await page.evaluate((away) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      ['wrc', 'grpb', 'police', 'pickup'].forEach((style, i) => {
        const v = game.layout.vehicles.find((v) => game.entry(v.id)?.spec?.style === style)!,
          { x, z } = game.walker;
        const a = (i * Math.PI) / 2;
        (game.entry(v.id)!.physics as import('../../src/physics/car').Car).place(world, x + Math.cos(a) * away, z + Math.sin(a) * away, 0);
      });
    }, away);
    await advanceTime(page, 600);
    return page.evaluate(() => {
      const { app, game } = (window as unknown as { simulator: Sim }).simulator;
      type Entity = import('playcanvas').Entity;
      const triangles = (e: Entity) => e.render!.meshInstances[0].mesh!.primitive[0].count / 3;
      return ['wrc', 'grpb', 'police', 'pickup'].map((style) => {
        const { x, z } = game.entry(game.layout.vehicles.find((v) => game.entry(v.id)?.spec?.style === style)!.id)!.physics.body.position;
        const body = (app.root.find((e) => e.name === 'Body' && !!(e as Entity).render) as Entity[]).reduce((a, b) => {
          const d = (e: Entity) => Math.hypot(e.getPosition().x - x, e.getPosition().z - z);
          return d(b) < d(a) ? b : a;
        });
        return { style, body: triangles(body), brakes: !!body.parent!.findByName('Brake lamps') };
      });
    });
  };
  for (const car of await at(5)) expect(car.body, car.style).toBeGreaterThan(5000);
  for (const car of await at(45)) {
    expect(car.body, car.style).toBeLessThan(1801);
    expect(car.brakes, car.style).toBe(true);
  }
});

for (const { group, ids, guns, beacons, close = 11 } of [
  { group: 'fire engines and buses', ids: ['fireEngine', 'wildland', 'bus', 'schoolBus'], guns: ['fireEngine', 'wildland'], beacons: ['fireEngine', 'wildland', 'schoolBus'] },
  { group: 'Humvee, plow, tractor and RS Tron', ids: ['humvee', 'plow', 'tractor', 'rstron'], guns: ['humvee'], beacons: ['plow'] },
  { group: 'motorcycles, scooter and snowmobile', ids: ['dirtBike', 'sportBike', 'scooter', 'snowmobile'], guns: [], beacons: [], close: 2.5 },
] as { group: string; ids: ModelId[]; guns: ModelId[]; beacons: ModelId[]; close?: number }[]) test(`the ${group} wear their detailed bodies, lights and guns up close`, async ({ page, browserName }) => {
  test.setTimeout(120_000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    world: import('../../src/world/map').MillValley;
    vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  };
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  /** Parks one of each round the player, `away` m off, and counts what its parts draw. The camera stands back from the player, so a bike, which swaps at a shorter distance, parks nearer. */
  const at = async (away: number) => {
    await page.evaluate(([ids, away]) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const { x, z } = game.walker;
      (ids as ModelId[]).forEach((model, i) => {
        const id = 'close-' + model,
          a = (i * Math.PI) / 2;
        if (!game.entry(id)) game.parkExtra({ id, model, x, z, yaw: 0 });
        (game.entry(id)!.physics as import('../../src/physics/car').Car).place(world, x + Math.cos(a) * (away as number), z + Math.sin(a) * (away as number), 0);
      });
    }, [ids, away] as const);
    await advanceTime(page, 600);
    return page.evaluate((ids) => {
      const { vehicles } = (window as unknown as { simulator: Sim }).simulator;
      return ids.map((id) => {
        const root = vehicles.get('close-' + id)!.root;
        const drawn = (name: string) => (root.findByName(name) as import('playcanvas').Entity | null)?.render!.meshInstances[0].mesh;
        // Which mesh a part draws: two can have the same number of triangles.
        const which = (name: string) => (drawn(name) as unknown as { id: number } | undefined)?.id;
        return { id, body: drawn('Body')!.primitive[0].count / 3, parts: { lamps: which('Lamps'), red: which('Beacon red'), gun: which('Gun') } };
      });
    }, ids);
  };
  const near = await at(close),
    far = await at(75);
  near.forEach((v, i) => {
    expect(v.body, v.id).toBeGreaterThan(6000);
    expect(far[i].body, v.id).toBeLessThan(3500);
    for (const part of ['lamps', 'red', 'gun'] as const) if (v.parts[part]) expect(v.parts[part], `${v.id} ${part}`).not.toBe(far[i].parts[part]);
  });
  expect(near.filter((v) => v.parts.gun).map((v) => v.id)).toEqual(guns);
  expect(near.filter((v) => v.parts.red).map((v) => v.id)).toEqual(beacons);
});

test('the aircraft wear their detailed bodies, blades and legs up close, and an ejected canopy stays gone', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  };
  const ids: ModelId[] = ['plane', 'cub', 'beaver', 'f16', 'jet', 'spooky', 'tanker', 'md500', 'apache'];
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  await skipDrawing(page);
  await page.evaluate((ids) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    ids.forEach((model, i) => game.parkExtra({ id: 'close-' + model, model, x: 100 + i * 60, z: 100, yaw: 0 }));
  }, ids);
  await advanceTime(page, 300);
  const { seen, canopy } = await page.evaluate((ids) => {
    const { vehicles } = (window as unknown as { simulator: Sim }).simulator;
    type Entity = import('playcanvas').Entity;
    const triangles = (root: Entity, name: string) => {
      const e = root.children.find((c) => c.name === name) as Entity | undefined;
      return e?.render ? e.render.meshInstances[0].mesh!.primitive[0].count / 3 : null;
    };
    const look = (id: string, away: number) => {
      const a = vehicles.get('close-' + id)!,
        eye = a.root.getPosition().clone();
      eye.x += away;
      a.update(0, eye, 1);
      return { body: triangles(a.root, 'Body')!, propeller: triangles(a.root, 'Propeller'), rotor: triangles(a.root, 'Rotor'), leg: triangles(a.root, 'Gear leg') };
    };
    const seen = ids.map((id) => ({ id, near: look(id, 6), far: look(id, 400), again: look(id, 6) }));
    // Off goes the F-16's canopy up close; it's still gone seen from far off and near again.
    const p = vehicles.get('close-f16')!.entry.physics as import('../../src/physics/plane').Plane;
    const shut = look('f16', 6).body;
    p.canopyGone = true;
    const gone = [look('f16', 6), look('f16', 400), look('f16', 6)].map((l) => l.body);
    p.canopyGone = false;
    look('f16', 400);
    return { seen, canopy: { shut, gone, back: look('f16', 6).body } };
  }, ids);
  for (const { id, near, far, again } of seen) {
    expect(near.body, id).toBeGreaterThan(6000);
    expect(far.body, id).toBeLessThan(2500);
    expect(again, id).toEqual(near);
    for (const part of ['propeller', 'rotor', 'leg'] as const) {
      expect(near[part] === null, `${id} ${part}`).toBe(far[part] === null);
      if (near[part]) expect(near[part], `${id} ${part}`).toBeGreaterThan(far[part]!);
    }
  }
  for (const body of canopy.gone) expect(body).toBeLessThan(2500);
  expect(canopy.back).toBe(canopy.shut);
});

test("the park's marked cars and trucks keep their painted bodies up close", async ({ page, browserName }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  const spots = [
    { id: 'ranger', model: 'humvee', paint: 0xc9b083 },
    { id: 'tour', model: 'suv', paint: 0xe0b81e },
    { id: 'tan', model: 'humvee', paint: undefined },
  ] as const;
  await page.evaluate((spots) => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation; vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor> } }).simulator;
    spots.forEach((s, i) => game.parkExtra({ ...s, x: 100 + 20 * i, z: 100, yaw: 0 }));
  }, spots);
  await advanceTime(page, 160);
  const drawn = await page.evaluate((spots) => {
    const { vehicles } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation; vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor> } }).simulator;
    return spots.map(({ id }) => {
      const v = vehicles.get(id)!, at = v.root.getPosition().clone();
      const size = () => (v.root.findByName('Body') as import('playcanvas').Entity).render!.meshInstances[0].mesh!.vertexBuffer.numVertices;
      v.update(0, at.clone().add({ x: 500, y: 0, z: 0 } as never), 1);
      const plain = size();
      v.update(0, at, 1);
      return size() > plain;
    });
  }, spots);
  // Their markings are painted on the plain body, so only the unmarked Humvee has a detailed one.
  expect(drawn).toEqual([false, false, true]);
  expect(errors).toEqual([]);
});

test('the powerboats wear their detailed bodies up close on the water, on the same lamps', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  };
  const ids: ModelId[] = ['speedboat', 'yacht', 'runabout', 'seaPickle', 'jetski', 'sloop'];
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  await skipDrawing(page);
  await page.evaluate((ids) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    ids.forEach((model, i) => game.parkExtra({ id: 'close-' + model, model, x: 100 + i * 40, z: 100, yaw: 0 }));
  }, ids);
  await advanceTime(page, 300);
  const seen = await page.evaluate((ids) => {
    const { vehicles } = (window as unknown as { simulator: Sim }).simulator;
    return ids.map((id) => {
      const a = vehicles.get('close-' + id)!;
      const look = (away: number) => {
        const eye = a.root.getPosition().clone();
        eye.x += away;
        a.update(0, eye, 1);
        const part = (name: string) => (a.root.findByName(name) as import('playcanvas').Entity | null)?.render!.meshInstances[0].mesh;
        return { body: part('Body')!.primitive[0].count / 3, lamps: (part('Lamps') as unknown as { id: number } | undefined)?.id };
      };
      return { id, near: look(4), far: look(400), again: look(4) };
    });
  }, ids);
  for (const { id, near, far, again } of seen) {
    if (id === 'sloop') expect(near.body, id).toBeLessThan(3000);
    else expect(near.body, id).toBeGreaterThan(5000);
    expect(far.body, id).toBeLessThan(2500);
    expect(again.body, id).toBe(near.body);
    expect(near.lamps, id).toBe(far.lamps);
  }
});
