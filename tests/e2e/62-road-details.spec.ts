import { expect, test } from '@playwright/test';
import { advanceTime, skipDrawing, startPlaying } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
};

test('door pulls dent and repair with the original body through a detail switch', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const cars = ['sedan', 'pickup', 'coupe', 'sport', 'maluch'] as const;
  await page.evaluate(ids => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    ids.forEach((model, i) => game.parkExtra({ id: 'door-' + model, model, x: 90 + 10 * i, z: 100, yaw: 0 }));
  }, cars);
  await advanceTime(page, 180);
  const result = await page.evaluate(ids => {
    const { vehicles } = (window as unknown as { simulator: Sim }).simulator;
    return ids.map(id => {
      const a = vehicles.get('door-' + id)!;
      const [y, z] = { sedan: [0.86, 0.54], pickup: [1.205, 0.23], coupe: [0.78, 0.24], sport: [0.79, 0.3], maluch: [0.754, 0.2] }[id];
      const body = (a.root.findByName('Body') as import('playcanvas').Entity).render!;
      const mesh = body.meshInstances[0].mesh!;
      const maxX = () => {
        const v: number[] = [];
        mesh.getPositions(v);
        let x = 0;
        for (let i = 0; i < v.length; i += 3) {
          if (Math.abs(v[i + 1] - y) < 0.035 && Math.abs(v[i + 2] - z) < 0.11) x = Math.max(x, v[i]);
        }
        return x;
      };
      if (id === 'coupe') {
        const read = (name: string) => {
          const vertices: number[] = [];
          (a.root.findByName(name) as import('playcanvas').Entity).render!.meshInstances[0].mesh!.getPositions(vertices);
          return vertices;
        };
        const shell = read('Body');
        // At the apex, the inner well should extend through the arch.
        const { wheelbase, wheelRadius, width, cgBehind } = a.entry.spec as import('../../src/gameplay/vehicles').CarSpec;
        for (const axle of [-wheelbase / 2 - cgBehind, wheelbase / 2 - cgBehind]) {
          const overlap = shell.some((x, i) => i % 3 === 0 && Math.abs(x - (width / 2 - 0.2)) < 0.001
            && Math.abs(Math.abs(shell[i + 2] - axle) - wheelRadius * 1.1) < 0.001
            && shell[i + 1] >= 2.1 * wheelRadius);
          if (!overlap) throw Error('Civic wheel well ends below the arch');
        }
        const light = read('Lamps'), brake = read('Brake lamps');
        const front = light.filter((_, i) => i % 3 === 1 && light[i+1] < 0);
        const red = brake.filter((_, i) => i % 3 === 1);
        if (!front.length || Math.min(...front) < 0.575 || !red.length || Math.min(...red) < 0.75)
          throw new Error('Si lamp draw overlaps the front bumper or rear clear lens');
      }
      const before = maxX();
      a.entry.dents.push({ point: [before, y, z], normal: [-1, 0, 0], depth: 0.12 });
      a.update(0, a.root.getPosition(), 1);
      const dented = maxX();
      a.entry.dents.length = 0;
      a.update(0);
      return { id, before, dented, after: maxX(), same: body.meshInstances.length === 1 && mesh === body.meshInstances[0].mesh };
    });
  }, cars);
  for (const car of result) {
    expect(car.same, car.id).toBe(true);
    expect(car.before, car.id).toBeGreaterThan(0.5);
    expect(car.dented, car.id).toBeLessThan(car.before - 0.025);
    expect(car.after, car.id).toBeCloseTo(car.before, 5);
  }
});

test('the fleet review shows paired, full-size views for each vehicle', async ({ page }) => {
  await page.goto(new URL('../../docs/model-review-2026-12-13/vehicles/fleet/index.html', import.meta.url).href);
  const pairs = await page.evaluate(async () => {
    const cars = document.querySelectorAll<HTMLButtonElement>('[data-model]');
    const angles = document.querySelectorAll<HTMLButtonElement>('[data-view]');
    for (const car of cars) {
      car.click();
      // Let the model change finish before another src change can cancel
      // its request mid-decode in Firefox.
      await Promise.all([...document.images].map((image) => image.decode()));
      for (const angle of angles) {
        angle.click();
        await Promise.all([...document.images].map(async (image, index) => {
          await image.decode();
          const suffix = [car.dataset.model, angle.dataset.view, index].join('-') + '.webp';
          if (!image.src.endsWith(suffix) || image.naturalWidth !== 1000 || image.naturalHeight !== 560)
            throw Error(suffix);
        }));
      }
    }
    return cars.length * angles.length;
  });
  expect(pairs).toBeGreaterThanOrEqual(132);
});

test('nearby boats swap only the hull, and cars and bikes their body and lamps, all but the cruiser', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const ids = ['runabout', 'seaPickle', 'speedboat', 'jetski', 'sloop', 'yacht',
    'scooter', 'dirtBike', 'cruiser', 'sportBike', 'snowmobile', 'bus', 'schoolBus', 'tractor', 'wildland', 'fireEngine', 'plow', 'police'] as const;
  await page.evaluate(models => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    models.forEach((model, i) => game.parkExtra({ id: 'detail-' + model, model, x: 100 + 30*i, z: 110, yaw: 0 }));
  }, ids);
  await advanceTime(page, 160);
  const results = await page.evaluate(models => {
    const { vehicles } = (window as unknown as { simulator: Sim }).simulator;
    return models.map(id => {
      const a = vehicles.get('detail-' + id)!;
      const at = a.root.getPosition().clone();
      const far = at.clone();
      far.x += 400;
      const mesh = (name: string) => (a.root.findByName(name) as import('playcanvas').Entity).render!.meshInstances[0].mesh!;
      const sample = (close: boolean, scale: number) => {
        a.update(0, close ? at : far, scale);
        const body = mesh('Body');
        return {
          body: body.id,
          vertices: body.vertexBuffer!.numVertices,
          lamps: mesh('Lamps').id,
          sails: id === 'sloop' ? [mesh('Mainsail').id, mesh('Jib').id] : [],
        };
      };
      return { id, boat: a.entry.spec.kind === 'boat', low: sample(true, 0), high: sample(true, 1),
        distant: sample(false, 1), again: sample(true, 1), restored: sample(true, 0) };
    });
  }, ids);
  for (const { id, boat, low, high, distant, again, restored } of results) {
    expect(low, id).toEqual(distant);
    expect(low, id).toEqual(restored);
    // A car's or bike's detailed body is its own copy, to dent, made afresh each time it's near.
    expect(boat || id === 'cruiser' ? high : { ...high, body: again.body }, id).toEqual(again);
    expect(high.sails, id).toEqual(low.sails);
    // The cruiser has no close-up body: it keeps its one damage mesh (specs/50-vehicle-silhouettes.md#close-up-cars).
    if (id === 'cruiser') expect(high, id).toEqual(low);
    else expect(high.vertices, id).toBeGreaterThan(low.vertices);
    if (boat) expect(high.lamps, id).toBe(low.lamps);
    else if (id !== 'cruiser') expect(high.lamps, id).not.toBe(low.lamps);
  }
});

test('the passenger car review compares matching builds and opens the right reference', async ({ page }) => {
  await page.goto(new URL('../../docs/model-review-2026-12-13/vehicles/bodywork/index.html#coupe', import.meta.url).href);
  const select = page.getByRole('combobox', { name: 'Vehicle' });
  await expect(select).toHaveValue('coupe');
  const count = await page.evaluate(async () => {
    const selector = document.querySelector('select')!;
    let pairs = 0;
    for (const option of selector.options) {
      selector.value = option.value;
      selector.dispatchEvent(new Event('change'));
      const reference = new Image();
      reference.src = document.querySelector<HTMLAnchorElement>('#sheet')!.href;
      await reference.decode();
      for (const button of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
        button.click();
        const frames = document.querySelectorAll<HTMLImageElement>('#stage img');
        if (frames.length !== 2) throw new Error('Missing comparison frame');
        await Promise.all([...frames].map(async (frame, index) => {
          await frame.decode();
          const name = option.value + '-' + button.dataset.view + '-' + index + '.webp';
          if (!frame.src.endsWith(name) || frame.naturalWidth !== 1000 || frame.naturalHeight !== 560) throw new Error(name);
        }));
        pairs++;
      }
    }
    return pairs;
  });
  expect(count).toBe(39);
  await page.getByRole('button', { name: 'Revised' }).click();
  await expect(page.getByRole('slider')).toHaveValue('0');
  await page.getByRole('button', { name: 'Before' }).click();
  await expect(page.getByRole('slider')).toHaveValue('100');
});
