import { describe, expect, it } from 'vitest';
import { sirenOf, wail } from '../../src/audio/horns';
import { Gearbox, winterMix, type Mix, ambienceFor, attenuate, blend, cabinLoopRpm, cabinHeard, cabinOf, engineUp, openAir, boatRpm, pistonTaxiRpm, cylindersOf, engineForStyle, engineOf, engines, firingRate, freewheelLoopTicks, mixFor, pawls, pistonLoopRpm, silentState, sirenRange, treadOf, turboprops, v8IdleRpm, wheelCircumference, type SoundState } from '../../src/audio/mix';
import { specs, type CarSpec, type PlaneSpec } from '../../src/gameplay/vehicles';

const car: SoundState = { ...silentState, mode: 'car', speed: 10, throttle: 1, rpm: 3000, engine: engines.four };

describe('gearbox', () => {
  it('idles when stopped, revs with speed, drops after an upshift and stays in range', () => {
    const box = new Gearbox(specs.sedan.topSpeed);
    expect(box.update(0)).toBe(900);
    let last = 0,
      dropped = false;
    for (let v = 0; v <= specs.sedan.topSpeed * 1.1; v += 0.05) {
      const gear = box.gear;
      const rpm = box.update(v);
      expect(rpm).toBeGreaterThanOrEqual(900);
      expect(rpm).toBeLessThanOrEqual(6000);
      if (box.gear === gear && v > 3) expect(rpm).toBeGreaterThanOrEqual(last - 1e-6);
      if (box.gear > gear) {
        expect(rpm).toBeLessThan(last);
        dropped = true;
      }
      last = rpm;
    }
    expect(dropped).toBe(true);
    expect(box.gear).toBe(5);
    expect(box.update(specs.sedan.topSpeed)).toBeLessThan(6000);
  });

  it("keeps each engine inside its own rev range and covers the vehicle's top speed", () => {
    for (const spec of [specs.maluch, specs.sport, specs.dirtBike, specs.sportBike, specs.cruiser, specs.scooter]) {
      const engine = engineOf(spec);
      const box = new Gearbox(spec.topSpeed, engine);
      for (let v = 0; v <= spec.topSpeed * 1.1; v += 0.1)
        for (const throttle of [0, 1]) {
          const rpm = box.update(v, throttle, 1 / 60);
          expect(rpm).toBeGreaterThanOrEqual(engine.idle);
          expect(rpm).toBeLessThanOrEqual(engine.redline);
        }
      expect(box.update(spec.topSpeed, 1, 1 / 60)).toBeLessThan(engine.redline);
    }
  });

  it('cuts the engine for 0.15 s at each upshift', () => {
    const box = new Gearbox(specs.sedan.topSpeed);
    let v = 0;
    while (box.gear === 1) box.update((v += 0.05), 1, 1 / 60);
    expect(box.shifting).toBeGreaterThan(0.1);
    for (let i = 0; i < 10; i++) box.update(v, 1, 1 / 60);
    expect(box.shifting).toBe(0);
    const cut = mixFor({ ...car, shift: true });
    expect(cut.engine.load).toBe(0);
    expect(cut.engine.gain).toBeLessThan(mixFor(car).engine.gain);
  });

  it('blips the gas as a race engine changes down off the gas, and only then', () => {
    const blips = (id: 'formula' | 'sport', gas: number) => {
      const box = new Gearbox(specs[id].topSpeed, engineOf(specs[id]));
      for (let v = 0; v < 70; v += 0.5) box.update(v, 1, 1 / 60);
      expect(box.blipping).toBe(0);
      let n = 0, longest = 0, now = 0;
      for (let v = 70; v > 5; v -= 0.5) {
        const before = box.gear;
        box.update(v, gas, 1 / 60);
        if (box.gear < before && box.blipping > 0) n++;
        now = box.blipping > 0 ? now + 1 / 60 : 0;
        longest = Math.max(longest, now);
      }
      return { n, longest };
    };
    const { n, longest } = blips('formula', 0);
    expect(n).toBe(4);
    expect(longest).toBeGreaterThan(0.09);
    expect(longest).toBeLessThan(0.16);
    expect(blips('formula', 1).n).toBe(0);
    expect(blips('sport', 0).n).toBe(0);
  });

  it('slips the clutch pulling away, so the gas lifts the revs before the car moves', () => {
    const box = new Gearbox(specs.sedan.topSpeed);
    expect(box.update(0, 0)).toBe(engines.four.idle);
    expect(box.update(0, 1)).toBeGreaterThan(engines.four.idle + 0.25 * (engines.four.redline - engines.four.idle));
    expect(box.gear).toBe(1);
  });

  it('keeps revs climbing from rest through first gear at steady throttle', () => {
    for (const spec of Object.values(specs)) {
      if (spec.kind !== 'car') continue;
      const engine = engineOf(spec);
      if (!engine.cylinders || engine.cvt) continue;
      for (const throttle of [0.5, 1]) {
        const box = new Gearbox(spec.topSpeed, engine);
        let last = box.update(0, throttle);
        expect(last).toBeGreaterThan(engine.idle);
        for (let step = 1; step <= 24; step++) {
          const rpm = box.update(spec.topSpeed * step / 100, throttle);
          expect(box.gear).toBe(1);
          expect(rpm, `${spec.name} at ${step}% of top speed`).toBeGreaterThan(last);
          last = rpm;
        }
        expect(last).toBeCloseTo(box.update(spec.topSpeed * 0.24, 0));
      }
    }
  });

  it("holds the scooter's revs with its CVT instead of shifting", () => {
    const engine = engineOf(specs.scooter);
    expect(engine.cvt).toBe(true);
    const box = new Gearbox(specs.scooter.topSpeed, engine);
    for (let v = 0; v <= specs.scooter.topSpeed; v += 0.1) box.update(v, 1, 1 / 60);
    expect(box.gear).toBe(1);
    expect(box.update(10, 1)).toBeGreaterThan(box.update(10, 0.2));
  });
});

describe('voices', () => {
  it('fires a two-cylinder, a four and a V8 at 1 : 2 : 4', () => {
    expect(cylindersOf(specs.maluch)).toBe(2);
    expect(cylindersOf(specs.compact)).toBe(4);
    expect(cylindersOf(specs.sedan)).toBe(6);
    expect(cylindersOf(specs.wagon)).toBe(5);
    expect(cylindersOf(specs.pickup)).toBe(8);
    expect(firingRate(3000, 4) / firingRate(3000, 2)).toBeCloseTo(2, 6);
    expect(firingRate(3000, 8) / firingRate(3000, 2)).toBeCloseTo(4, 6);
    expect(mixFor({ ...car, engine: engineOf(specs.pickup) }).engine.freq).toBeCloseTo(firingRate(3000, 8), 6);
  });

  it('gives motorcycles one or two cylinders and bicycles no engine at all', () => {
    expect(cylindersOf(specs.scooter)).toBe(1);
    expect(cylindersOf(specs.dirtBike)).toBe(1);
    expect(cylindersOf(specs.sportBike)).toBe(4);
    expect(cylindersOf(specs.cruiser)).toBe(2);
    expect(cylindersOf(specs.roadBike)).toBe(0);
    expect(mixFor({ ...car, engine: engineOf(specs.roadBike) }).engine.gain).toBe(0);
  });

  it('gives each vehicle its own engine', () => {
    expect(engineOf(specs.maluch).name).toBe('twin');
    const cars = { compact: 'four', coupe: 'fourHigh', hatchback: 'fourWarm', sedan: 'six', minivan: 'v6', suv: 'v6', wagon: 'dieselFive', pickup: 'truckV8', offroad: 'trailV8', sport: 'flatSix', rs6: 'turboV8', nightcar: 'blownV8', webcar: 'buggyFour', police: 'v8', rstron: 'v8' } as const;
    for (const [model, name] of Object.entries(cars)) expect(engineOf(specs[model as keyof typeof cars]).name, model).toBe(name);
    expect(engineOf(specs.scooter).name).toBe('scooter');
    expect(engineOf(specs.dirtBike).name).toBe('single');
    expect(engineOf(specs.sportBike).name).toBe('bikeFour');
    expect(engineOf(specs.cruiser).name).toBe('vTwin');
    expect(engineOf(specs.bmx).cylinders).toBe(0);
    for (const e of Object.values(engines)) {
      expect(e.firing.length).toBe(e.cylinders);
      expect(e.bank.length).toBe(e.cylinders);
      for (const a of e.firing) expect(a >= 0 && a < 720).toBe(true);
    }
  });

  it('is louder with the gas down than coasting', () => {
    expect(mixFor(car).engine.gain).toBeGreaterThan(mixFor({ ...car, throttle: 0 }).engine.gain);
    expect(mixFor(car).engine.load).toBe(1);
    expect(mixFor(car).engine.rpm).toBe(3000);
  });

  it('squeals only when skidding on pavement, crunches on dirt, and grows wind with speed squared', () => {
    expect(mixFor({ ...car, skid: 0 }).squeal).toBe(0);
    expect(mixFor({ ...car, skid: 0.8 }).squeal).toBeGreaterThan(mixFor({ ...car, skid: 0.3 }).squeal);
    const dirt = mixFor({ ...car, skid: 0.8, surface: 'dirt' });
    expect(dirt.squeal).toBe(0);
    expect(dirt.crunch).toBeGreaterThan(0);
    expect(mixFor({ ...car, speed: 20 }).wind / mixFor({ ...car, speed: 10 }).wind).toBeCloseTo(4, 1);
  });

  // Straight ahead on a road there was only the engine: no sound of the tires at all.
  it('drums the tires on the road, louder and brighter with speed, and hisses in the wet', () => {
    const none = { amount: 0, slip: 0 };
    const on = (speed: number, more: Partial<SoundState['tires'] & object> = {}, vehicle = specs.sedan) =>
      mixFor({ ...car, speed, tireCrunch: 0, tires: { front: none, rear: none, rolling: 1, wet: 0, ...more }, tread: treadOf(vehicle as CarSpec) }).tires;
    expect(on(0).road).toBe(0);
    expect(on(13).road).toBeGreaterThan(0);
    expect(on(30).road / on(15).road).toBeGreaterThan(2);
    expect(on(30).tone).toBeGreaterThan(on(10).tone);
    expect(on(20, { rolling: 0 }).road).toBe(0);
    expect(on(20).hiss).toBe(0);
    expect(on(20, { wet: 1 }).hiss).toBeGreaterThan(0);
    // An off-roader's blocks hum at the rate they strike, and a tank's pads clank; a sedan's hardly do.
    expect(on(20, {}, specs.offroad).lug).toBeGreaterThan(5 * on(20).lug);
    expect(on(20, {}, specs.offroad).lugRate).toBeCloseTo(2 * on(10, {}, specs.offroad).lugRate, 6);
    expect(on(10, {}, specs.tank).steel).toBe(1);
    // Heavier squeals deeper.
    const pitch = (m: keyof typeof specs) => treadOf(specs[m] as CarSpec).pitch;
    expect(pitch('bus')).toBeLessThan(pitch('sedan'));
    expect(pitch('sedan')).toBeLessThan(pitch('maluch'));
    // Paused, or on a bicycle (its tires are recorded), nothing.
    expect(mixFor({ ...car, speed: 20, tires: { front: none, rear: none, rolling: 1, wet: 0 }, paused: true }).tires.road).toBe(0);
    expect(mixFor({ ...car, speed: 8, tireCrunch: 0, engine: engines.none, bike: 'bicycle', tires: { front: none, rear: none, rolling: 1, wet: 0 } }).tires.road).toBe(0);
  });

  it('raises the propeller and jet pitch with the throttle', () => {
    const plane: SoundState = { ...silentState, mode: 'plane', plane: 'cessna', throttle: 0.2, speed: 30 };
    expect(mixFor({ ...plane, throttle: 1 }).prop.freq).toBeGreaterThan(mixFor(plane).prop.freq);
    const jet: SoundState = { ...plane, plane: 'iskra' };
    expect(mixFor({ ...jet, throttle: 1 }).loops.jet.rate).toBeGreaterThan(mixFor(jet).loops.jet.rate);
    expect(mixFor(jet).prop.gain).toBe(0);
  });

  it('gives the hang glider no engine, wind in the wires, and a variometer that beeps faster as it climbs', () => {
    const glider: SoundState = { ...silentState, mode: 'plane', plane: 'glider', throttle: 1, speed: 14 };
    const m = mixFor(glider);
    expect(m.prop.gain + m.jet.gain + Object.values(m.loops).reduce((s, l) => s + l.gain, 0)).toBe(0);
    expect(m.wind).toBeGreaterThan(0);
    expect(mixFor({ ...glider, speed: 20 }).wind).toBeGreaterThan(m.wind);
    // Silent sinking or barely climbing; beeping from 0.25 m/s, faster and higher the faster it climbs.
    expect(mixFor({ ...glider, vario: -1 }).vario.gain).toBe(0);
    expect(mixFor({ ...glider, vario: 0.2 }).vario.gain).toBe(0);
    const slow = mixFor({ ...glider, vario: 0.5 }).vario,
      fast = mixFor({ ...glider, vario: 3 }).vario;
    expect(slow.gain).toBeGreaterThan(0);
    expect(fast.rate).toBeGreaterThan(slow.rate);
    expect(fast.freq).toBeGreaterThan(slow.freq);
  });

  it('gives each new aircraft its own engine', () => {
    const plane: SoundState = { ...silentState, mode: 'plane', plane: 'cessna', throttle: 1, speed: 30 };
    // The Beaver's big radial turns slower and deeper than the Cessna; the Cub's four a little quicker.
    expect(mixFor({ ...plane, plane: 'beaver' }).loops.piston.rate).toBeLessThan(mixFor(plane).loops.piston.rate);
    expect(mixFor({ ...plane, plane: 'cub' }).loops.piston.rate).toBeGreaterThan(mixFor(plane).loops.piston.rate);
    // The gyrocopter's four turns quicker still, through a three-bladed pusher, and no jet.
    const gyro = mixFor({ ...plane, plane: 'gyro' });
    expect(gyro.loops.piston.rate).toBeGreaterThan(mixFor({ ...plane, plane: 'cub' }).loops.piston.rate);
    expect(gyro.loops.jet.gain).toBe(0);
    expect(gyro.prop.gain).toBeGreaterThan(0);
    // The helicopter: no sound with the rotor still, then a blade buzz near 41 Hz and a turbine whine at speed.
    const heli: SoundState = { ...plane, plane: 'md500' };
    const still = mixFor({ ...heli, throttle: 0, speed: 0 });
    expect(still.prop.gain + still.jet.gain + still.loops.heli.gain).toBe(0);
    const flying = mixFor(heli);
    expect(flying.prop.freq).toBeCloseTo(41, 0);
    expect(flying.prop.gain).toBeGreaterThan(0);
    expect(flying.jet.freq).toBeGreaterThan(mixFor({ ...heli, throttle: 0.5 }).jet.freq);
    // The recorded turbine plays at speed, winding up with the rotor.
    expect(flying.loops.heli.gain).toBeGreaterThan(0);
    expect(flying.loops.heli.rate).toBeGreaterThan(mixFor({ ...heli, throttle: 0.6 }).loops.heli.rate);
  });

  it('goes silent when paused, muted, or standing still on foot', () => {
    for (const state of [{ ...car, paused: true, siren: 'police' as const, sirens: [{ distance: 10, doppler: 1, at: { x: 0, y: 0, z: 0 } }] }, { ...car, volume: 0, siren: 'police' as const }]) {
      const m = mixFor(state);
      expect(m.engine.gain + m.squeal + m.crunch + m.wind + m.prop.gain + m.jet.gain + m.traffic.gain + m.aircraft.gain).toBe(0);
      expect(m.loops.piston.gain + m.loops.taxi.gain + m.loops.radial.gain + m.loops.cabin.gain + m.loops.turboprop.gain + m.loops.jet.gain + m.loops.heli.gain + m.freewheel.gain + m.chain).toBe(0);
      expect(m.siren + m.sirens.reduce((sum, s) => sum + s.gain, 0)).toBe(0);
    }
    const still = mixFor({ ...silentState, mode: 'foot' });
    expect(still.engine.gain + still.wind).toBe(0);
  });
});

describe('sounds around town', () => {
  it('fade to nothing at 120 m', () => {
    expect(attenuate(120)).toBe(0);
    expect(attenuate(10)).toBeGreaterThan(attenuate(60));
  });

  const at = { x: 3, y: 1, z: -5 };
  const near = { distance: 5, speed: 12, rpm: 2500, engine: engines.v8, doppler: 1, at };

  it("plays the nearest NPC car's own engine where it is, louder up close", () => {
    const close = mixFor({ ...silentState, traffic: near });
    expect(close.traffic.rpm).toBe(2500);
    expect(close.traffic.freq).toBeCloseTo(firingRate(2500, 8), 6);
    expect(close.traffic.at).toEqual(at);
    expect(close.traffic.gain).toBeGreaterThan(mixFor({ ...silentState, traffic: { ...near, distance: 25 } }).traffic.gain);
    expect(mixFor({ ...silentState, traffic: { ...near, distance: 61 } }).traffic.gain).toBe(0);
  });

  // It cut in at 30 m from nothing to near half its close level (finding 5.22).
  it('fades passing traffic in smoothly from 60 m, with no step anywhere', () => {
    let last = 0;
    for (let d = 60; d >= 1; d -= 0.25) {
      const gain = mixFor({ ...silentState, traffic: { ...near, distance: d } }).traffic.gain;
      expect(gain).toBeGreaterThanOrEqual(last);
      // Each quarter meter nearer, at most a tenth louder: no step anywhere.
      expect(gain - last, `at ${d} m`).toBeLessThan(0.1 * gain + 0.0005);
      last = gain;
    }
  });

  // Passing buses played only the faint model meant to sit under your own diesel's recording:
  // 9 dB quieter than a sedan.
  it('plays a passing truck, tank or dirt bike its recording, where it is, with its Doppler shift', () => {
    for (const [style, loop] of [['bus', 'diesel'], ['fireEngine', 'diesel'], ['tank', 'turbine'], ['dirtBike', 'dirtBike']] as const) {
      const e = engineForStyle(style);
      const hear = (more: Partial<typeof near> = {}) => mixFor({ ...silentState, traffic: { ...near, engine: e, rpm: e.redline * 0.6, ...more } }).traffic;
      const passing = hear();
      expect(passing.recording?.loop, style).toBe(loop);
      expect(passing.recording!.gain, style).toBeGreaterThan(passing.gain);
      expect(hear({ doppler: 1.1 }).recording!.rate, style).toBeCloseTo(passing.recording!.rate * 1.1, 6);
      expect(hear({ distance: 25 }).recording!.gain, style).toBeLessThan(passing.recording!.gain);
      expect(hear({ distance: 61 }).recording?.gain ?? 0, style).toBe(0);
    }
    expect(mixFor({ ...silentState, traffic: near }).traffic.recording).toBeNull();
  });

  it('shifts passing traffic by its Doppler factor', () => {
    const coming = mixFor({ ...silentState, traffic: { ...near, doppler: 1.05 } });
    expect(coming.traffic.rpm).toBeCloseTo(2500 * 1.05, 6);
    expect(coming.traffic.freq).toBeCloseTo(firingRate(2500, 8) * 1.05, 6);
  });

  it('drones the nearest pattern airplane out to 600 m, with its Doppler shift', () => {
    const plane = { distance: 200, doppler: 1, at };
    const overhead = mixFor({ ...silentState, aircraft: plane });
    expect(overhead.aircraft.gain).toBeGreaterThan(0);
    expect(overhead.aircraft.at).toEqual(at);
    expect(mixFor({ ...silentState, aircraft: { ...plane, distance: 600 } }).aircraft.gain).toBe(0);
    expect(mixFor({ ...silentState, aircraft: { ...plane, doppler: 1.1 } }).aircraft.freq).toBeCloseTo(overhead.aircraft.freq * 1.1, 6);
    expect(mixFor({ ...silentState, aircraft: plane, paused: true }).aircraft.gain).toBe(0);
  });
});

describe('rustling bushes', () => {
  const car: SoundState = { ...silentState, mode: 'car', speed: 8 };
  it('rustles only in a bush, on the move, on the ground, louder deeper in and faster', () => {
    expect(mixFor({ ...car, brush: 0 }).rustle).toBe(0);
    expect(mixFor({ ...car, brush: 1, speed: 0.3 }).rustle).toBe(0);
    expect(mixFor({ ...car, brush: 1, mode: 'plane' }).rustle).toBe(0);
    const deep = mixFor({ ...car, brush: 1 }).rustle;
    expect(deep).toBeGreaterThan(0);
    expect(mixFor({ ...car, brush: 0.3 }).rustle).toBeLessThan(deep);
    expect(mixFor({ ...car, brush: 1, speed: 2 }).rustle).toBeLessThan(deep);
    expect(mixFor({ ...car, brush: 1, speed: 20 }).rustle).toBeCloseTo(mixFor({ ...car, brush: 1, speed: 10 }).rustle, 6);
    expect(mixFor({ ...car, brush: 1, mode: 'foot' }).rustle).toBeLessThanOrEqual(deep / 3 + 1e-9);
  });
});

describe('airplanes', () => {
  const plane: SoundState = { ...silentState, mode: 'plane', plane: 'cessna', throttle: 0.2, speed: 30 };

  it('plays each airplane its own recorded engine, faster and louder with the throttle', () => {
    const cases = [
      ['cessna', 'piston'],
      ['cargo', 'turboprop'],
      ['iskra', 'jet'],
    ] as const;
    for (const [style, loop] of cases) {
      const low = mixFor({ ...plane, plane: style });
      const high = mixFor({ ...plane, plane: style, throttle: 1 });
      expect(low.loops[loop].gain, style).toBeGreaterThan(0);
      expect(high.loops[loop].gain, style).toBeGreaterThan(low.loops[loop].gain);
      expect(high.loops[loop].rate, style).toBeGreaterThan(low.loops[loop].rate);
      // The C-130's turbines whine on the jet's recording over its propellers.
      for (const other of ['piston', 'turboprop', 'jet'] as const) if (other !== loop && !(style === 'cargo' && other === 'jet')) expect(low.loops[other].gain, `${style} ${other}`).toBe(0);
      for (const rate of [low.loops[loop].rate, high.loops[loop].rate]) {
        expect(rate).toBeGreaterThanOrEqual(0.5);
        expect(rate).toBeLessThanOrEqual(1.6);
      }
    }
  });

  it("runs the Cessna's recording at its engine's RPM", () => {
    const full = mixFor({ ...plane, throttle: 1 });
    expect(full.loops.piston.rate).toBeCloseTo(2700 / pistonLoopRpm, 6);
  });

  // Every piston airplane droned the one cruise recording, slowed to mud at idle.
  it('taxis a piston airplane on its low-throttle recording and crossfades into the cruise as the revs rise', () => {
    for (const style of ['cessna', 'cub', 'gyro', 'beaver'] as const) {
      const low = style === 'beaver' ? 'radial' : 'taxi';
      const idle = mixFor({ ...plane, plane: style, throttle: 0 });
      const full = mixFor({ ...plane, plane: style, throttle: 1 });
      expect(idle.loops[low].gain, style).toBeGreaterThan(0);
      expect(idle.loops.piston.gain, style).toBe(0);
      expect(idle.loops[low === 'taxi' ? 'radial' : 'taxi'].gain, style).toBe(0);
      expect(full.loops.piston.gain, style).toBeGreaterThan(0);
      expect(full.loops[low].gain, style).toBe(0);
      for (const voice of [idle.loops[low], full.loops.piston]) {
        expect(voice.rate, style).toBeGreaterThanOrEqual(0.5);
        expect(voice.rate, style).toBeLessThanOrEqual(1.6);
      }
      // The synthesized propeller stands in only until the recordings load.
      expect(idle.prop.gain, style).toBeGreaterThan(0);
    }
    // The Cessna idles at 700 RPM, against the taxi's 900.
    expect(mixFor({ ...plane, throttle: 0 }).loops.taxi.rate).toBeCloseTo(700 / pistonTaxiRpm, 6);
    // Partway through, both play.
    const mid = mixFor({ ...plane, throttle: 0.2625 });
    expect(mid.loops.taxi.gain).toBeGreaterThan(0);
    expect(mid.loops.piston.gain).toBeGreaterThan(0);
  });

  it('crossfades at even loudness: the two shares squared sum to one', () => {
    const [from, to] = [1000, 1450];
    expect(blend(900, from, to)).toEqual({ low: 1, high: 0 });
    expect(blend(1500, from, to)).toEqual({ low: 0, high: 1 });
    for (let rpm = from; rpm <= to; rpm += 15) {
      const { low, high } = blend(rpm, from, to);
      expect(low * low + high * high).toBeCloseTo(1, 9);
    }
    expect(blend(1225, from, to).low).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it('hums the cabin under the cruise in a closed cabin, never at idle or in the open gyrocopter', () => {
    for (const style of ['cessna', 'cub', 'beaver'] as const) {
      const idle = mixFor({ ...plane, plane: style, throttle: 0 });
      const full = mixFor({ ...plane, plane: style, throttle: 1 });
      expect(idle.loops.cabin.gain, style).toBe(0);
      expect(full.loops.cabin.gain, style).toBeGreaterThan(0);
      expect(full.loops.cabin.gain, style).toBeLessThan(full.loops.piston.gain / 2);
      expect(full.loops.cabin.rate, style).toBeLessThanOrEqual(1.6);
    }
    expect(mixFor({ ...plane, plane: 'gyro', throttle: 1 }).loops.cabin.gain).toBe(0);
    expect(mixFor({ ...plane, plane: 'cessna', throttle: 1 }).loops.cabin.rate).toBeCloseTo(2700 / cabinLoopRpm, 6);
  });

  it('keeps a piston airplane quiet while it cranks, and brings it in as it catches', () => {
    expect(engineUp(0)).toBe(0);
    expect(engineUp(1.9)).toBe(0);
    expect(engineUp(2.75)).toBeGreaterThan(0);
    expect(engineUp(2.75)).toBeLessThan(1);
    expect(engineUp(3.5)).toBe(1);
    expect(engineUp(60)).toBe(1);
    for (const style of ['cessna', 'beaver', 'gyro'] as const) {
      const cranking = mixFor({ ...plane, plane: style, throttle: 0.5, starting: 0 });
      expect(Object.values(cranking.loops).reduce((t, l) => t + l.gain, 0), style).toBe(0);
      expect(cranking.prop.gain, style).toBe(0);
      expect(mixFor({ ...plane, plane: style, throttle: 0.5, starting: 1 })).toEqual(mixFor({ ...plane, plane: style, throttle: 0.5 }));
    }
  });

  it("runs the C-130's four turboprops slightly apart, so they beat against each other", () => {
    expect(turboprops).toHaveLength(4);
    const detunes = turboprops.map((t) => t.detune);
    expect(new Set(detunes).size).toBe(4);
    for (const d of detunes) {
      expect(d).toBeGreaterThan(0.97);
      expect(d).toBeLessThan(1.03);
    }
    const offsets = turboprops.map((t) => t.offset);
    expect(new Set(offsets).size).toBe(4);
    for (const o of offsets) expect(o >= 0 && o < 1).toBe(true);
    // Two engines on each wing.
    expect(turboprops.filter((t) => t.pan < 0)).toHaveLength(2);
    expect(turboprops.filter((t) => t.pan > 0)).toHaveLength(2);
    expect(turboprops.reduce((sum, t) => sum + t.pan, 0)).toBeCloseTo(0, 6);
  });

  it("drones a pattern airplane's recorded engine with its Doppler shift", () => {
    const at = { x: 0, y: 100, z: 0 };
    const coming = mixFor({ ...silentState, aircraft: { distance: 200, doppler: 1.1, at } });
    const going = mixFor({ ...silentState, aircraft: { distance: 200, doppler: 0.9, at } });
    expect(coming.aircraft.rate).toBeGreaterThan(going.aircraft.rate);
    expect(coming.aircraft.rate / going.aircraft.rate).toBeCloseTo(1.1 / 0.9, 6);
  });
});

describe('bikes', () => {
  const bicycle: SoundState = { ...silentState, mode: 'car', bike: 'bicycle', engine: engines.none, speed: 6, throttle: 0 };

  it("ticks a coasting bicycle's freewheel once per pawl, faster with speed", () => {
    const coasting = mixFor(bicycle);
    expect(coasting.freewheel.gain).toBeGreaterThan(0);
    expect(coasting.freewheel.rate).toBeCloseTo((6 / wheelCircumference) * pawls, 6);
    expect(mixFor({ ...bicycle, speed: 12 }).freewheel.rate).toBeCloseTo(coasting.freewheel.rate * 2, 6);
    expect(mixFor({ ...bicycle, speed: 0.2 }).freewheel.gain).toBe(0);
  });

  it('whirs the chain instead while pedaling', () => {
    const pedaling = mixFor({ ...bicycle, throttle: 1 });
    expect(pedaling.freewheel.gain).toBe(0);
    expect(pedaling.chain).toBeGreaterThan(0);
    expect(mixFor({ ...bicycle, throttle: 1, speed: 2 }).chain).toBeLessThan(pedaling.chain);
    expect(mixFor(bicycle).chain).toBe(0);
    // Cars and motorcycles have neither.
    const motorcycle = mixFor({ ...bicycle, bike: 'motorcycle', engine: engines.single, rpm: 4000 });
    expect(motorcycle.freewheel.gain + motorcycle.chain).toBe(0);
    expect(mixFor(car).freewheel.gain + mixFor(car).chain).toBe(0);
  });

  // The bicycles' recordings, in every season (specs/52-autumn.md#sound).
  it('rolls a bicycle on its recorded tires, quicker and louder with speed, softer on pavement', () => {
    const dirt = { ...bicycle, surface: 'dirt' as const };
    const slow = mixFor({ ...dirt, speed: 3 }),
      fast = mixFor({ ...dirt, speed: 12 });
    expect(slow.loops.mtbRoll.gain).toBeGreaterThan(0);
    expect(fast.loops.mtbRoll.gain).toBeGreaterThan(slow.loops.mtbRoll.gain);
    expect(fast.loops.mtbRoll.rate).toBeGreaterThan(slow.loops.mtbRoll.rate);
    expect(mixFor({ ...bicycle, surface: 'pavement', speed: 12 }).loops.mtbRoll.gain).toBeLessThan(fast.loops.mtbRoll.gain);
    expect(mixFor({ ...dirt, speed: 0 }).loops.mtbRoll.gain).toBe(0);
    // Motorcycles and cars keep their own sounds.
    expect(mixFor({ ...dirt, bike: 'motorcycle', engine: engines.single, rpm: 4000 }).loops.mtbRoll.gain).toBe(0);
    expect(mixFor({ ...car, surface: 'dirt' }).loops.mtbRoll.gain).toBe(0);
  });

  it("ticks the recorded freewheel at the wheel's pawl rate while coasting, not while pedaling", () => {
    const coasting = mixFor(bicycle);
    expect(coasting.loops.mtbFreewheel.gain).toBeGreaterThan(0);
    expect(coasting.loops.mtbFreewheel.rate).toBeCloseTo(coasting.freewheel.rate / freewheelLoopTicks, 6);
    expect(mixFor({ ...bicycle, throttle: 1 }).loops.mtbFreewheel.gain).toBe(0);
    expect(mixFor({ ...bicycle, speed: 0.2 }).loops.mtbFreewheel.gain).toBe(0);
  });

  it('skids a bicycle on its recordings off pavement, by how hard its tires slide', () => {
    expect(mixFor({ ...bicycle, surface: 'dirt', skid: 0.8 }).bikeSkid).toBeCloseTo(0.8, 6);
    expect(mixFor({ ...bicycle, surface: 'dirt', skid: 0 }).bikeSkid).toBe(0);
    expect(mixFor({ ...bicycle, surface: 'pavement', skid: 0.8 }).bikeSkid).toBe(0);
    expect(mixFor({ ...bicycle, surface: 'dirt', skid: 0.8, bike: 'motorcycle', engine: engines.single, rpm: 4000 }).bikeSkid).toBe(0);
    expect(mixFor({ ...bicycle, surface: 'dirt', skid: 0.8, paused: true }).bikeSkid).toBe(0);
  });

  it('blows more wind past a rider than past a car', () => {
    const fast = { ...car, speed: 25 };
    expect(mixFor({ ...fast, bike: 'motorcycle' }).wind).toBeGreaterThan(mixFor(fast).wind * 1.3);
  });

  it('revs motorcycles more quickly than cars, with more mechanical clatter', () => {
    for (const e of [engines.scooter, engines.single, engines.bikeFour, engines.vTwin]) {
      expect(e.response, e.name).toBeLessThan(engines.four.response);
      expect(e.clatter, e.name).toBeGreaterThan(engines.four.clatter);
    }
  });
});

describe('police', () => {
  const at = { x: 0, y: 1, z: -50 };

  it('gives the cruiser a V8', () => {
    expect(engineForStyle('police').name).toBe('v8');
  });

  it('wails between 700 and 1600 Hz, up and back every 4 s', () => {
    expect(wail(0)).toBeCloseTo(700, 6);
    expect(wail(2)).toBeCloseTo(1600, 6);
    expect(wail(4)).toBeCloseTo(700, 6);
    expect(wail(1)).toBeGreaterThan(wail(0.5));
    expect(wail(3)).toBeLessThan(wail(2.5));
    for (let t = 0; t < 8; t += 0.1) {
      expect(wail(t)).toBeGreaterThanOrEqual(700 - 1e-9);
      expect(wail(t)).toBeLessThanOrEqual(1600 + 1e-9);
    }
  });

  it("sounds your cruiser's siren only while it's on", () => {
    expect(mixFor(car).siren).toBe(0);
    expect(mixFor({ ...car, siren: 'police' }).siren).toBeGreaterThan(0);
    // A fire engine's is louder, and its own kind.
    const fire = mixFor({ ...car, siren: 'fire' });
    expect(fire.sirenKind).toBe('fire');
    expect(fire.siren).toBeGreaterThan(mixFor({ ...car, siren: 'police' }).siren);
    // On foot, it isn't yours to hear up close.
    expect(mixFor({ ...silentState, siren: 'police' }).siren).toBe(0);
  });

  // Its flashing red lights are the same flag as a cruiser's, and it wailed at every school stop.
  it('gives a cruiser a siren and the school bus, lit up at its stop, none', () => {
    expect(sirenOf('police')).toBe('police');
    expect(sirenOf('schoolBus')).toBeNull();
  });

  it('plays the two nearest NPC sirens within 400 m, louder up close, with their Doppler shift', () => {
    const sirens = [
      { distance: 300, doppler: 1, at },
      { distance: 50, doppler: 1.05, at },
      { distance: 120, doppler: 0.95, at },
      { distance: 20, doppler: 1, at: { ...at, x: 5 } },
    ];
    const m = mixFor({ ...silentState, sirens });
    expect(m.sirens).toHaveLength(2);
    expect(m.sirens.map((s) => s.rate)).toEqual([1, 1.05]);
    expect(m.sirens[0].gain).toBeGreaterThan(m.sirens[1].gain);
    expect(m.sirens[0].at).toEqual({ ...at, x: 5 });
    const far = mixFor({ ...silentState, sirens: [{ distance: sirenRange, doppler: 1, at }] });
    expect(far.sirens.every((s) => s.gain === 0)).toBe(true);
    // Always two voices, so the audio graph keeps its shape.
    expect(mixFor(silentState).sirens).toHaveLength(2);
  });
});

describe('military vehicles', () => {
  it('gives the Humvee a diesel and the tank a turbine, each a recording that rises with the revs', () => {
    expect(engineOf(specs.humvee).name).toBe('diesel');
    expect(engineOf(specs.tank).name).toBe('turbine');
    for (const [spec, loop] of [
      [specs.humvee, 'diesel'],
      [specs.tank, 'turbine'],
    ] as const) {
      const e = engineOf(spec);
      const idle = mixFor({ ...car, engine: e, rpm: e.idle, throttle: 0, speed: 0 });
      const flat = mixFor({ ...car, engine: e, rpm: e.redline, throttle: 1 });
      expect(idle.loops[loop].gain, loop).toBeGreaterThan(0);
      expect(flat.loops[loop].gain, loop).toBeGreaterThan(idle.loops[loop].gain);
      expect(flat.loops[loop].rate, loop).toBeGreaterThan(idle.loops[loop].rate);
      expect(idle.loops[loop].rate, loop).toBeCloseTo(1, 1);
      expect(flat.loops[loop].rate, loop).toBeLessThanOrEqual(2);
      // The synthesized engine stays underneath, quieter than the recording.
      expect(flat.engine.gain, loop).toBeLessThan(flat.loops[loop].gain);
      for (const other of ['piston', 'turboprop', 'jet', 'heli', loop === 'diesel' ? 'turbine' : 'diesel'] as const) expect(flat.loops[other].gain).toBe(0);
    }
    // Other cars play no recording.
    expect(Object.values(mixFor(car).loops).every((l) => l.gain === 0)).toBe(true);
  });

  it('gives the fire engine and the buses the Humvee’s recorded diesel', () => {
    for (const spec of [specs.fireEngine, specs.bus, specs.schoolBus]) {
      const e = engineOf(spec);
      expect(e.name, spec.name).toBe('diesel');
      const flat = mixFor({ ...car, engine: e, rpm: e.redline, throttle: 1 });
      expect(flat.loops.diesel.gain, spec.name).toBeGreaterThan(0);
    }
  });
});

describe("the speedboat's recorded idle", () => {
  it('plays a recorded big-cam V8 idle at idle, fading into the modeled engine as the revs rise', () => {
    const e = engineOf(specs.speedboat);
    const boat = { ...car, engine: e, surface: 'water' as const, boat: { slap: 0, luff: 0 } };
    const idle = mixFor({ ...boat, rpm: boatRpm(e, 0), throttle: 0, speed: 0 });
    const low = mixFor({ ...boat, rpm: boatRpm(e, 0.03), throttle: 0.3, speed: 2 });
    const flat = mixFor({ ...boat, rpm: boatRpm(e, 1), throttle: 1, speed: 40 });
    // At idle the recording stands in for the modeled engine, played near as recorded.
    expect(idle.loops.v8idle.gain).toBeGreaterThan(0);
    expect(idle.loops.v8idle.rate).toBeCloseTo(e.idle / v8IdleRpm, 6);
    expect(idle.engine.recorded).toBe(1);
    // Loud enough for the lope to carry: well over twice the modeled idle it stands in for.
    expect(idle.loops.v8idle.gain).toBeGreaterThan(2.5 * idle.engine.gain);
    // Off idle it fades out, played a little faster; flat out it's the modeled engine alone.
    expect(low.loops.v8idle.gain).toBeLessThan(idle.loops.v8idle.gain);
    expect(low.loops.v8idle.rate).toBeGreaterThan(idle.loops.v8idle.rate);
    expect(low.engine.recorded).toBeGreaterThan(0);
    expect(low.engine.recorded).toBeLessThan(1);
    expect(flat.loops.v8idle.gain).toBe(0);
    expect(flat.engine.recorded).toBe(0);
    // While it plays, it's never sped past 1.6 times as recorded.
    for (let r = 0; r <= 1; r += 0.01) {
      const m = mixFor({ ...boat, rpm: boatRpm(e, r), throttle: r, speed: 10 });
      if (m.loops.v8idle.gain > 0) expect(m.loops.v8idle.rate).toBeLessThan(1.6);
    }
    // No other engine plays it.
    expect(mixFor({ ...car, engine: engines.v8, rpm: engines.v8.idle }).loops.v8idle.gain).toBe(0);
    expect(mixFor({ ...car, engine: engines.v8, rpm: engines.v8.idle }).engine.recorded).toBe(0);
  });
});

describe('turret motors', () => {
  it("whirs while a turret turns, faster and louder the faster it slews: the tank's deep hydraulics, the Apache's higher electric drive", () => {
    expect((specs.tank as CarSpec).turret!.motor).toBe('hydraulic');
    expect((specs.apache as PlaneSpec).gun!.motor).toBe('electric');
    // The Humvee's gunner turns its ring by hand.
    expect((specs.humvee as CarSpec).turret!.motor).toBeUndefined();
    const still = mixFor({ ...car, turret: { motor: 'hydraulic', speed: 0 } });
    const slow = mixFor({ ...car, turret: { motor: 'hydraulic', speed: 0.3 } });
    const fast = mixFor({ ...car, turret: { motor: 'hydraulic', speed: 1 } });
    expect(still.turret.gain).toBe(0);
    expect(mixFor(car).turret.gain).toBe(0);
    expect(slow.turret.gain).toBeGreaterThan(0);
    expect(fast.turret.gain).toBeGreaterThan(slow.turret.gain);
    expect(fast.turret.freq).toBeGreaterThan(slow.turret.freq);
    const electric = mixFor({ ...car, turret: { motor: 'electric', speed: 1 } });
    expect(electric.turret.freq).toBeGreaterThan(fast.turret.freq * 2);
    expect(mixFor({ ...car, paused: true, turret: { motor: 'hydraulic', speed: 1 } }).turret.gain).toBe(0);
  });
});

describe("the F-16's weapons", () => {
  const flying: SoundState = { ...silentState, mode: 'plane', plane: 'f16', throttle: 0.8, speed: 200 };

  it('buzzes the Vulcan at 100 Hz only while it fires', () => {
    expect(mixFor(flying).vulcan.gain).toBe(0);
    const firing = mixFor({ ...flying, vulcan: true });
    expect(firing.vulcan.gain).toBeGreaterThan(0);
    expect(firing.vulcan.freq).toBe(100);
  });

  it('plays the recorded M61 burst as recorded while the Vulcan fires, louder than its synthesized buzz', () => {
    expect(mixFor(flying).loops.vulcan.gain).toBe(0);
    const firing = mixFor({ ...flying, vulcan: true });
    expect(firing.loops.vulcan.rate).toBe(1);
    expect(firing.loops.vulcan.gain).toBeGreaterThan(firing.vulcan.gain);
    expect(mixFor({ ...flying, vulcan: true, paused: true }).loops.vulcan.gain).toBe(0);
  });

  it('growls low while the seeker locks, and sings high once it has', () => {
    expect(mixFor(flying).seeker.gain).toBe(0);
    expect(mixFor({ ...flying, seeker: 'search' }).seeker.gain).toBe(0);
    const locking = mixFor({ ...flying, seeker: 'locking' });
    const locked = mixFor({ ...flying, seeker: 'locked' });
    expect(locking.seeker.gain).toBeGreaterThan(0);
    expect(locked.seeker.gain).toBeGreaterThan(0);
    expect(locking.seeker.freq).toBeCloseTo(400, -1);
    expect(locked.seeker.freq).toBe(1600);
    expect(mixFor({ ...flying, seeker: 'locked', paused: true }).seeker.gain).toBe(0);
  });

  it('plays the jet recording for the F-16', () => {
    expect(mixFor(flying).loops.jet.gain).toBeGreaterThan(0);
  });
});

describe("the Apache's rotor", () => {
  const apache: SoundState = { ...silentState, mode: 'plane', plane: 'apache', throttle: 1, speed: 30 };

  it('booms with the recorded Huey rotor, not the MD 500\'s JetRanger, winding up with the rotor', () => {
    const full = mixFor(apache);
    expect(full.loops.rotor.gain).toBeGreaterThan(0);
    expect(full.loops.heli.gain).toBe(0);
    expect(full.loops.rotor.rate).toBeGreaterThan(mixFor({ ...apache, throttle: 0.6 }).loops.rotor.rate);
    const still = mixFor({ ...apache, throttle: 0 });
    expect(still.loops.rotor.gain).toBe(0);
    // Louder than the MD 500's recording.
    const md500 = mixFor({ ...apache, plane: 'md500' });
    expect(md500.loops.rotor.gain).toBe(0);
    expect(full.loops.rotor.gain).toBeGreaterThan(md500.loops.heli.gain);
  });
});

describe('ambience', () => {
  // On foot, standing still was silence plus footsteps (finding 5.1).
  const park = { daylight: 1, rain: 0, town: 0.1, coast: 0, cabin: openAir, height: 1.7, underwater: false };
  it('sings with birds by day and crickets by night', () => {
    const noon = ambienceFor(park);
    expect(noon.birds).toBeGreaterThan(0.1);
    expect(noon.crickets).toBe(0);
    const night = ambienceFor({ ...park, daylight: 0 });
    expect(night.crickets).toBeGreaterThan(0.08);
    expect(night.birds).toBeLessThan(0.01);
  });

  it('hushes birds and crickets in the rain', () => {
    expect(ambienceFor({ ...park, rain: 1 }).birds).toBeLessThan(0.5 * ambienceFor(park).birds);
    expect(ambienceFor({ ...park, daylight: 0, rain: 1 }).crickets).toBeLessThan(0.5 * ambienceFor({ ...park, daylight: 0 }).crickets);
  });

  it('hums with the town where it is busy, over fewer birds', () => {
    const downtown = ambienceFor({ ...park, town: 1 });
    expect(downtown.town).toBeGreaterThan(2 * ambienceFor(park).town);
    expect(downtown.birds).toBeLessThan(ambienceFor(park).birds);
  });

  it('breaks surf on the shore, and none inland', () => {
    expect(ambienceFor({ ...park, coast: 1 }).surf).toBeGreaterThan(0.2);
    expect(ambienceFor(park).surf).toBe(0);
  });

  it('comes through each vehicle as much as its body lets it, from its seat', () => {
    const open = ambienceFor({ ...park, coast: 1, town: 0.5 });
    const inside = (spec: (typeof specs)[keyof typeof specs]) => ambienceFor({ ...park, coast: 1, town: 0.5, cabin: cabinOf(spec) });
    // Out in the open on a bike, a horse (no vehicle), a boat, the hang glider or the gyrocopter.
    for (const spec of [specs.roadBike, specs.cruiser, specs.scooter, specs.runabout, specs.jetski, specs.glider, undefined]) {
      expect(cabinOf(spec)).toEqual(openAir);
    }
    expect({ gain: cabinOf(specs.gyro).gain, cutoff: cabinOf(specs.gyro).cutoff, world: cabinOf(specs.gyro).world }).toEqual({ gain: 1, cutoff: 20000, world: openAir.world });
    expect(inside(specs.webcar).birds).toBeGreaterThan(0.7 * open.birds);
    // A closed car or SUV much less, an airplane or helicopter hardly at all, the tank not at all.
    for (const k of ['birds', 'town', 'surf'] as const) {
      expect(inside(specs.sedan)[k]).toBeLessThanOrEqual(0.2 * open[k]);
      expect(inside(specs.suv)[k]).toBeLessThanOrEqual(0.2 * open[k]);
      expect(inside(specs.plane)[k]).toBeLessThanOrEqual(0.06 * open[k]);
      expect(inside(specs.md500)[k]).toBeLessThanOrEqual(0.06 * open[k]);
      expect(inside(specs.tank)[k]).toBeLessThanOrEqual(0.03 * open[k]);
    }
    expect(inside(specs.humvee).birds).toBeGreaterThan(inside(specs.sedan).birds);
    expect(inside(specs.sedan).birds).toBeGreaterThan(inside(specs.plane).birds);
    expect(inside(specs.plane).birds).toBeGreaterThan(inside(specs.tank).birds);
    // And muffled: what's left loses its highs.
    const tone = (cabin: ReturnType<typeof cabinOf>) => mixFor({ ...silentState, surroundings: { ...park, cabin } }).ambienceCutoff;
    expect(tone(openAir)).toBe(20000);
    expect(tone(cabinOf(specs.sedan))).toBeLessThanOrEqual(1000);
    expect(tone(cabinOf(specs.f16))).toBeLessThan(tone(cabinOf(specs.sedan)));
  });

  it('muffles the world’s sounds and your own engine through the body too, less than the ambience (specs/10-sound.md#cabin)', () => {
    // Out in the open, nothing is muffled.
    for (const spec of [specs.roadBike, specs.cruiser, specs.runabout, specs.glider, specs.gyro, undefined]) {
      expect(cabinOf(spec).world, spec?.name).toEqual({ gain: 1, cutoff: 20000 });
      expect(cabinOf(spec).own.cutoff, spec?.name).toBe(20000);
    }
    // In the gyrocopter's open seat the engine and rotor are right beside you: louder, not muffled.
    expect(cabinOf(specs.gyro).own.gain).toBeGreaterThan(1);
    expect(cabinOf(specs.gyro).own.gain).toBeLessThanOrEqual(1.5);
    for (const spec of [specs.roadBike, specs.cruiser, specs.runabout, specs.glider, undefined]) expect(cabinOf(spec).own.gain, spec?.name).toBe(1);
    const closed = [specs.webcar, specs.humvee, specs.sedan, specs.suv, specs.plane, specs.md500, specs.f16, specs.tank];
    for (const spec of closed) {
      const c = cabinOf(spec);
      // Shots, crashes and sirens come through the body, but louder and brighter than the birds:
      // they're loud to start with, and a game has to let you hear them.
      expect(c.world.gain, spec.name).toBeGreaterThanOrEqual(c.gain);
      expect(c.world.cutoff, spec.name).toBeGreaterThanOrEqual(c.cutoff);
      // Your own engine is right there, under the floor and the firewall: muffled least of all.
      expect(c.own.gain, spec.name).toBeGreaterThanOrEqual(c.world.gain);
      expect(c.own.cutoff, spec.name).toBeGreaterThanOrEqual(c.world.cutoff);
      expect(c.own.gain, spec.name).toBeGreaterThanOrEqual(0.5);
    }
    // But closed in, both are well muffled: the world to under a third and its highs above 1 kHz
    // cut, your own engine to about half and its highs above 1.2 kHz.
    for (const spec of [specs.sedan, specs.suv, specs.plane, specs.md500, specs.tank]) {
      expect(cabinOf(spec).world.gain, spec.name).toBeLessThanOrEqual(0.3);
      expect(cabinOf(spec).world.cutoff, spec.name).toBeLessThanOrEqual(1000);
      expect(cabinOf(spec).own.gain, spec.name).toBeLessThanOrEqual(0.6);
      expect(cabinOf(spec).own.cutoff, spec.name).toBeLessThanOrEqual(1200);
    }
    // The Humvee's thin body less so, but still clearly.
    expect(cabinOf(specs.humvee).world.cutoff).toBeLessThanOrEqual(1500);
    expect(cabinOf(specs.humvee).own.cutoff).toBeLessThanOrEqual(2000);
    // The thinner the body, the more comes through.
    expect(cabinOf(specs.webcar).world.cutoff).toBeGreaterThan(cabinOf(specs.humvee).world.cutoff);
    expect(cabinOf(specs.humvee).world.cutoff).toBeGreaterThan(cabinOf(specs.sedan).world.cutoff);
    expect(cabinOf(specs.sedan).world.cutoff).toBeGreaterThan(cabinOf(specs.plane).world.cutoff);
    expect(cabinOf(specs.plane).world.cutoff).toBeGreaterThan(cabinOf(specs.tank).world.cutoff);
    expect(cabinOf(specs.sedan).world.gain).toBeGreaterThan(cabinOf(specs.tank).world.gain);
    // The mix carries it, from either camera; knowing nothing of where you are, nothing's muffled.
    const inSedan = mixFor({ ...silentState, surroundings: { ...park, cabin: cabinOf(specs.sedan) } });
    expect(inSedan.world).toEqual(cabinOf(specs.sedan).world);
    expect(inSedan.own).toEqual(cabinOf(specs.sedan).own);
    expect(mixFor(silentState).world).toEqual({ gain: 1, cutoff: 20000 });
    expect(mixFor(silentState).own).toEqual({ gain: 1, cutoff: 20000 });
  });

  it('is heard through the body only from its seat: from a chase camera you hear it from outside', () => {
    for (const spec of [specs.sedan, specs.suv, specs.humvee, specs.webcar, specs.plane, specs.md500, specs.f16, specs.tank, specs.gyro, specs.runabout, specs.roadBike, undefined]) {
      expect(cabinHeard(true, spec), spec?.name).toEqual(cabinOf(spec));
      expect(cabinHeard(false, spec), spec?.name).toEqual(openAir);
    }
  });

  it('lets more in, and your engines louder, as the AC-130’s ramp comes down', () => {
    for (const spec of [specs.spooky]) {
      const shut = cabinHeard(true, spec, 0),
        half = cabinHeard(true, spec, 0.5),
        down = cabinHeard(true, spec, 1);
      expect(shut, spec.name).toEqual(cabinOf(spec));
      for (const [k, of] of [
        ['ambience', (c: typeof shut) => c],
        ['world', (c: typeof shut) => c.world],
        ['own', (c: typeof shut) => c.own],
      ] as const) {
        expect(of(half).gain, `${spec.name} ${k}`).toBeGreaterThan(of(shut).gain);
        expect(of(down).gain, `${spec.name} ${k}`).toBeGreaterThan(of(half).gain);
        expect(of(half).cutoff, `${spec.name} ${k}`).toBeGreaterThan(of(shut).cutoff);
        expect(of(down).cutoff, `${spec.name} ${k}`).toBeGreaterThan(of(half).cutoff);
        // Still inside the hold, though: not as open as the open air.
        expect(of(down).cutoff, `${spec.name} ${k}`).toBeLessThan(20000);
      }
      // The engines' roar comes in through the open back, louder than with the ramp up.
      expect(down.own.gain, spec.name).toBeGreaterThan(1);
      // From the chase camera, it's the outside either way.
      expect(cabinHeard(false, spec, 1)).toEqual(openAir);
    }
    // An airplane with no ramp has nothing to open.
    expect(cabinHeard(true, specs.plane, 1)).toEqual(cabinOf(specs.plane));
  });

  it('fades with height over the ground or the water below', () => {
    const at = (height: number) => ambienceFor({ ...park, coast: 1, town: 0.5, height });
    const ground = at(1.7);
    expect(at(10)).toEqual(ground);
    expect(at(40).birds).toBeCloseTo(ground.birds / 2, 5);
    for (const k of ['town', 'surf'] as const) expect(at(200)[k]).toBeLessThanOrEqual(ground[k] / 2 + 1e-9);
    expect(at(100).birds).toBeLessThan(ground.birds / 3);
    expect(ambienceFor({ ...park, daylight: 0, height: 100 }).crickets).toBeLessThan(ambienceFor({ ...park, daylight: 0 }).crickets / 3);
    expect(at(300).birds).toBe(0);
    expect(ambienceFor({ ...park, daylight: 0, height: 300 }).crickets).toBe(0);
    // The town and the surf carry farther, but not a kilometer up.
    expect(at(300).town).toBeGreaterThan(0);
    expect(at(1000).town).toBe(0);
    expect(at(600).surf).toBe(0);
    // Higher, the highs go too.
    const tone = (height: number) => mixFor({ ...silentState, surroundings: { ...park, height } }).ambienceCutoff;
    expect(tone(1.7)).toBe(20000);
    expect(tone(200)).toBeLessThan(4000);
  });

  it('in an airplane 300 m up is all but silent and muffled', () => {
    const park0 = Object.values(ambienceFor({ ...park, coast: 1, town: 0.5 })).reduce((a, b) => a + b);
    const flying = Object.values(ambienceFor({ ...park, coast: 1, town: 0.5, cabin: cabinOf(specs.plane), height: 300 })).reduce((a, b) => a + b);
    expect(flying).toBeLessThan(0.02 * park0);
  });

  it("under water gives way to the deep's own murmur", () => {
    const open = ambienceFor({ ...park, coast: 1, town: 0.5 });
    expect(open.underwater).toBe(0);
    const under = ambienceFor({ ...park, coast: 1, underwater: true });
    expect(under.underwater).toBeGreaterThan(0.2);
    for (const k of ['birds', 'crickets', 'town', 'surf'] as const) expect(under[k]).toBe(0);
  });

  it('is silent paused, at zero volume, or with nothing known of the surroundings', () => {
    const quiet = (state: Partial<SoundState>) => Object.values(mixFor({ ...silentState, surroundings: park, ...state }).ambience).every((v) => v === 0);
    expect(quiet({ paused: true })).toBe(true);
    expect(quiet({ volume: 0 })).toBe(true);
    expect(quiet({ surroundings: undefined })).toBe(true);
    expect(quiet({})).toBe(false);
  });
});

describe('a fire', () => {
  // Burning vehicles had no crackle (finding 5.6).
  const at = { x: 0, y: 0, z: 0 };
  const fire = (distance: number, heat = 1) => mixFor({ ...silentState, fire: { distance, heat, at } }).fire;
  it('roars close by, hotter louder, and is gone past 90 m', () => {
    expect(fire(5).gain).toBeGreaterThan(0.3);
    expect(fire(5, 0.3).gain).toBeLessThan(0.5 * fire(5).gain);
    expect(fire(40).gain).toBeLessThan(fire(5).gain);
    expect(fire(95).gain).toBe(0);
    expect(fire(5).at).toEqual(at);
    expect(mixFor({ ...silentState }).fire.gain).toBe(0);
    expect(mixFor({ ...silentState, paused: true, fire: { distance: 5, heat: 1, at } }).fire.gain).toBe(0);
  });
});


describe("winter's loops (specs/48-seasons.md#sound)", () => {
  const foot = { ...silentState, mode: 'foot' as const };
  it('hiss under skis and skates by speed, and nothing standing or in summer', () => {
    expect(winterMix(foot)).toEqual({});
    const slow = winterMix({ ...foot, winter: { stance: { gear: 'skis', speed: 4, scrub: 0 } } });
    const fast = winterMix({ ...foot, winter: { stance: { gear: 'skis', speed: 15, scrub: 0 } } });
    expect(fast.skiGlide!.gain).toBeGreaterThan(slow.skiGlide!.gain);
    expect(fast.skiGlide!.rate).toBeGreaterThan(slow.skiGlide!.rate);
    expect(winterMix({ ...foot, winter: { stance: { gear: 'skis', speed: 0.1, scrub: 0 } } }).skiGlide?.gain ?? 0).toBe(0);
    expect(winterMix({ ...foot, winter: { stance: { gear: 'skates', speed: 6, scrub: 0 } } }).skateGlide!.gain).toBeGreaterThan(0);
  });

  it('crunch under your tires in snow, louder the faster, and the plow scrapes while it clears', () => {
    const car = { ...silentState, mode: 'car' as const, speed: 10 };
    expect(winterMix({ ...car, winter: { snow: { condition: 'packed', depth: 0.1 } } }).tiresSnow!.gain).toBeGreaterThan(0);
    expect(winterMix({ ...car, winter: { snow: null } }).tiresSnow?.gain ?? 0).toBe(0);
    expect(winterMix({ ...car, speed: 20, winter: { snow: { condition: 'packed', depth: 0.1 } } }).tiresSnow!.gain).toBeGreaterThan(winterMix({ ...car, winter: { snow: { condition: 'packed', depth: 0.1 } } }).tiresSnow!.gain);
    expect(winterMix({ ...car, winter: { plowing: 1 } }).plowScrape!.gain).toBeGreaterThan(0);
  });

  it('ring the sleigh bells faster as the reindeer run harder, and murmur round the crowds', () => {
    const sleigh = { ...silentState, mode: 'plane' as const, plane: 'sleigh' as const, speed: 20 };
    expect(winterMix({ ...sleigh, throttle: 1 }).bellsRun!.rate).toBeGreaterThan(winterMix({ ...sleigh, throttle: 0.2 }).bellsRun!.rate);
    expect(winterMix({ ...foot, winter: { crowd: 0.8 } }).crowdMurmur!.gain).toBeGreaterThan(winterMix({ ...foot, winter: { crowd: 0.2 } }).crowdMurmur!.gain);
  });
});

describe('the dirt bike and the snowmobile (a recorded single)', () => {
  it('share the dirt bike’s recorded engine, sped up with the revs over the model, and the plow runs a truck’s diesel', () => {
    expect(engineForStyle('dirtBike')).toBe(engines.single);
    expect(engineForStyle('snowmobile')).toBe(engines.single);
    expect(engineForStyle('plow')).toBe(engines.diesel);
    const bike = { ...silentState, mode: 'car' as const, engine: engines.single, speed: 8 };
    const idle = mixFor({ ...bike, rpm: engines.single.idle, throttle: 0 });
    const high = mixFor({ ...bike, rpm: engines.single.redline * 0.9, throttle: 1 });
    expect(idle.loops.dirtBike.gain).toBeGreaterThan(0);
    expect(high.loops.dirtBike.rate).toBeGreaterThan(idle.loops.dirtBike.rate * 1.4);
    expect(high.loops.dirtBike.gain).toBeGreaterThan(idle.loops.dirtBike.gain);
    // The recording carries most of it; the model keeps the pitch exact underneath.
    expect(high.engine.recorded).toBeGreaterThan(0.5);
    expect(mixFor({ ...bike, engine: engines.four, rpm: 3000 }).loops.dirtBike.gain).toBe(0);
  });
});

describe("winter's reindeer bells", () => {
  it('jingle while reindeer trot after you, louder the more of them and the faster', () => {
    const foot = { ...silentState, mode: 'foot' as const };
    expect(winterMix({ ...foot, winter: { reindeer: 0 } }).bellsTrot?.gain ?? 0).toBe(0);
    const one = winterMix({ ...foot, winter: { reindeer: 0.3 } }).bellsTrot!;
    const all = winterMix({ ...foot, winter: { reindeer: 1 } }).bellsTrot!;
    expect(all.gain).toBeGreaterThan(one.gain);
  });
});

describe('thrusters (specs/10-sound.md#your-vehicle)', () => {
  const pack = (thrust: number, more: Partial<SoundState> = {}) => mixFor({ ...silentState, mode: 'foot', jetpack: thrust, ...more });
  const armor = (a: { speed?: number; climb?: number; boost?: boolean }) => mixFor({ ...silentState, mode: 'foot', armor: { speed: 0, climb: 0, boost: false, ...a } });
  const loud = (m: Mix) => m.thruster.roar.gain + m.thruster.rush.gain + m.thruster.rumble;

  it("burns a jet pack louder, with a faster roar, and brighter at full thrust than at a quarter, and is silent when it doesn't burn", () => {
    const full = pack(1),
      quarter = pack(0.25);
    expect(loud(full)).toBeGreaterThan(1.5 * loud(quarter));
    expect(full.thruster.roar.rate).toBeGreaterThan(quarter.thruster.roar.rate);
    expect(full.thruster.roar.rate).toBeLessThanOrEqual(1);
    expect(full.thruster.cutoff).toBeGreaterThan(quarter.thruster.cutoff);
    // The jet's whine and hiss kept out: slowed, and low-passed hard at a low burn.
    expect(quarter.thruster.cutoff).toBeLessThan(1700);
    expect(full.thruster.cutoff).toBeLessThanOrEqual(4000);
    expect(full.thruster.rush.rate).toBeLessThanOrEqual(0.9);
    expect(full.thruster.rush.gain).toBeGreaterThan(quarter.thruster.rush.gain);
    expect(loud(pack(0))).toBe(0);
    expect(loud(pack(1, { paused: true }))).toBe(0);
  });

  it("plays no airplane jet and no sine whine for a jet pack", () => {
    expect(pack(1).loops.jet.gain).toBe(0);
    expect(pack(1).jet.gain).toBe(0);
  });

  it('burns Steelsuit harder the harder he works: descending, hovering, cruising, climbing, boosting', () => {
    const order = [armor({ climb: -9 }), armor({}), armor({ speed: 14 }), armor({ climb: 9 }), armor({ speed: 30, boost: true })];
    for (let i = 1; i < order.length; i++) expect(loud(order[i]), `step ${i}`).toBeGreaterThan(loud(order[i - 1]));
    expect(loud(order[0])).toBeGreaterThan(0);
    // Boosting is brighter, the more so the faster, and the wind rises with his speed.
    expect(order[4].thruster.cutoff).toBeGreaterThan(order[3].thruster.cutoff);
    expect(armor({ speed: 60, boost: true }).thruster.cutoff).toBeGreaterThan(order[4].thruster.cutoff);
    expect(armor({ speed: 60, boost: true }).wind).toBeGreaterThan(2 * armor({ speed: 30, boost: true }).wind);
    expect(armor({ speed: 30, boost: true }).wind).toBeGreaterThan(0);
    expect(armor({ speed: 30, boost: true }).loops.jet.gain).toBe(0);
  });

  it('burns nothing walking, or as another hero', () => {
    expect(loud(mixFor({ ...silentState, mode: 'foot', speed: 5 }))).toBe(0);
  });
});

describe('jets and the C-130 (specs/10-sound.md#your-vehicle)', () => {
  const flying = (plane: 'iskra' | 'f16' | 'cargo', throttle: number) => mixFor({ ...silentState, mode: 'plane', plane, throttle, speed: 100 });

  it("plays the Iskra's and F-16's jet no faster than recorded, mellow at low throttle and brighter with it", () => {
    for (const plane of ['iskra', 'f16'] as const) {
      const low = flying(plane, 0.3),
        full = flying(plane, 1);
      expect(full.loops.jet.rate, plane).toBeLessThanOrEqual(1);
      expect(low.loops.jet.cutoff, plane).toBeLessThan(2000);
      expect(full.loops.jet.cutoff!, plane).toBeGreaterThan(low.loops.jet.cutoff!);
      // No synthesized whine, and a rumble under the jet that rises with the throttle.
      expect(full.jet.gain, plane).toBe(0);
      expect(full.thruster.rumble, plane).toBeGreaterThan(low.thruster.rumble);
      expect(low.thruster.rumble, plane).toBeGreaterThan(0);
      // Felt even at idle, where it was all but silent.
      expect(flying(plane, 0).thruster.rumble, plane).toBeGreaterThan(0.25);
    }
    expect(flying('f16', 1).loops.jet.rate).toBeLessThan(flying('iskra', 1).loops.jet.rate);
  });

  it("lights the F-16's afterburner only on command, and the Iskra has none", () => {
    expect(flying('f16', 0.8).thruster.roar.gain).toBe(0);
    expect(flying('f16', 1).thruster.roar.gain).toBe(0);
    expect(mixFor({ ...silentState, mode: 'plane', plane: 'f16', throttle: 1, burner: 1 }).thruster.roar.gain).toBeGreaterThan(0.5);
    expect(flying('iskra', 1).thruster.roar.gain).toBe(0);
    // It rumbles deeper than the Iskra, and more with the burner lit.
    expect(flying('f16', 0.5).thruster.rumble).toBeGreaterThan(flying('iskra', 0.5).thruster.rumble);
    expect(mixFor({ ...silentState, mode: 'plane', plane: 'f16', throttle: 1, burner: 1 }).thruster.rumble).toBeGreaterThan(flying('f16', 1).thruster.rumble);
  });

  it("beats the C-130's propellers at its four blades' rate, with the T56's whine over them", () => {
    const low = flying('cargo', 0.3),
      full = flying('cargo', 1);
    for (const m of [low, full]) {
      expect(m.loops.turboprop.rate).toBeGreaterThanOrEqual(0.66);
      expect(m.loops.turboprop.rate).toBeLessThanOrEqual(0.7 + 1e-9);
      expect(m.loops.jet.highpass).toBe(800);
      expect(m.loops.jet.cutoff).toBe(3500);
      expect(m.jet.gain).toBe(0);
    }
    expect(full.loops.jet.gain).toBeGreaterThan(low.loops.jet.gain);
    expect(low.loops.jet.gain).toBeGreaterThan(0);
  });
});
