import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closestOnSegment, parseMap, type MapJson } from '../../src/world/map';
import { allAirfieldProps } from '../../src/world/solids';
import { baseFrame } from '../../src/world/military-base';
import { Forest } from '../../src/world/trees';
import { layOutParks, ParkObstacles } from '../../src/world/parks';
import { jetpackPlaces, millValleyLayout } from '../../src/gameplay/fleet';
import { activityMap } from '../../src/gameplay/activity-map';
import { garageSpots } from '../../src/gameplay/garage';
import { shopSpots } from '../../src/gameplay/shops';
import { storyMap, townSafeAreas } from '../../src/gameplay/story-map';
import { streetlightSpots } from '../../src/world/street';
import { specs, type ModelId, type PlaneSpec } from '../../src/gameplay/vehicles';
import { flightCourses } from '../../src/gameplay/challenges';
import { Helicopter } from '../../src/physics/helicopter';
import { Gyro } from '../../src/physics/gyro';
import { Plane } from '../../src/physics/plane';
import { readTerrain } from './map-files';
import { lighthouseClear, lighthouseLayout } from '../../src/world/lighthouse';

// Aircraft around town (specs/05-flight.md#aircraft-around-town), laid out as the game does:
// with the forest and the parks' equipment in the way.
const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const parks = layOutParks(world);
const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...parkSolid.near(x, z, r)];
const layout = millValleyLayout(world, forest);
const courses = flightCourses(world, world.lookout);

const project = (lat: number, lon: number) => ({
  x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
  z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
});
const reach = (model: ModelId) => {
  const s = specs[model];
  return s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
};

const places: { name: string; at: { x: number; z: number }; within: number; ids: [string, ModelId][] }[] = [
  { name: 'Boyle Park', at: project(37.905204, -122.53819), within: 150, ids: [['boyle-heli', 'md500']] },
  {
    name: 'the community center',
    at: project(37.8987822, -122.527883),
    within: 400,
    ids: [
      ['community-heli', 'md500'],
      ['community-gyro', 'gyro'],
      ['community-apache', 'apache'],
    ],
  },
  {
    name: 'Fort Baker',
    at: project(37.837055, -122.479662),
    within: 400,
    ids: [
      ['fort-heli', 'md500'],
      ['fort-gyro', 'gyro'],
      ['fort-apache', 'apache'],
    ],
  },
  { name: 'Old Mill Elementary', at: project(37.906137, -122.552533), within: 60, ids: [['oldmill-heli', 'md500']] },
  // On top of Hawk Hill, instead of a car.
  { name: 'Hawk Hill', at: project(37.88359, -122.53015), within: 80, ids: [['hawk-hill-heli', 'md500']] },
  { name: 'Redwood High School', at: project(37.9381, -122.5242), within: 250, ids: [['redwood-heli', 'md500']] },
  { name: 'Corte Madera Town Park', at: project(37.92698, -122.52454), within: 200, ids: [['corte-madera-gyro', 'gyro']] },
  {
    name: 'Duxbury Point Light',
    at: world.lighthouse!,
    within: 250,
    ids: [
      ['duxbury-gyro', 'gyro'],
      ['duxbury-apache', 'apache'],
    ],
  },
];
// The lighthouse's tower and keeper's cottage, which the layout's world doesn't see as solid.
const light = lighthouseLayout(world.lighthouse!, (x, z) => world.terrain.heightAt(x, z));

describe('aircraft around town', () => {
  for (const place of places)
    for (const [id, model] of place.ids)
      it(`parks the ${model} ${id} near ${place.name}, on open, level ground`, () => {
        const v = layout.vehicles.find((w) => w.id === id)!;
        expect(v, id).toBeDefined();
        expect(v.model).toBe(model);
        expect(Math.hypot(v.x - place.at.x, v.z - place.at.z)).toBeLessThan(place.within);
        const R = reach(model);
        const y = world.ground(v.x, v.z, 1e4).y;
        expect(y).toBeGreaterThan(world.waterLevel + 0.5);
        let lo = y,
          hi = y;
        for (let k = 0; k < 16; k++) {
          const x = v.x + Math.cos((k * Math.PI) / 8) * R,
            z = v.z + Math.sin((k * Math.PI) / 8) * R;
          const g = world.ground(x, z, 1e4).y;
          lo = Math.min(lo, g);
          hi = Math.max(hi, g);
          expect(world.roadAt(x, z), `${id} road at ${k}`).toBeFalsy();
        }
        expect(hi - lo).toBeLessThanOrEqual(0.4);
        expect(world.roadAt(v.x, v.z)).toBeFalsy();
        expect(world.solid(v.x, v.z, R, y + 0.2, y + 3)).toBeNull();
        expect(forest.clutter(v.x, v.z, R)).toBe(false);
        for (const piece of parks.pieces) expect(Math.hypot(piece.x - v.x, piece.z - v.z), piece.kind).toBeGreaterThan(R + 1);
        for (const c of courses) if (c.target) expect(Math.hypot(c.target.x - v.x, c.target.z - v.z), c.id).toBeGreaterThan(c.target.radius + R);
        for (const w of layout.vehicles) if (w !== v) expect(Math.hypot(w.x - v.x, w.z - v.z), w.id).toBeGreaterThan(reach(w.model) + R + 2);
      });

  it.each(['duxbury-gyro', 'duxbury-apache'])("stands %s clear of Duxbury Point Light's tower and cottage", (id) => {
    const v = layout.vehicles.find((w) => w.id === id)!;
    const R = reach(v.model);
    for (let k = 0; k < 16; k++) expect(lighthouseClear(light, v.x + Math.cos((k * Math.PI) / 8) * R, v.z + Math.sin((k * Math.PI) / 8) * R, 2), `${k}`).toBe(true);
    expect(lighthouseClear(light, v.x, v.z, R + 2)).toBe(true);
  });

  it('stands the Apache on the grass halfway between Lighthouse Road and the cliff, facing the tower', () => {
    const v = layout.vehicles.find((w) => w.id === 'duxbury-apache')!;
    const pad = world.lighthouse!;
    const s = light.seaward;
    // Within 8 m of its aim: 14 m toward the sea from the pad's middle and 40 m across.
    const aim = { x: pad.x + s.x * 14 - s.z * 40, z: pad.z + s.z * 14 + s.x * 40 };
    expect(Math.hypot(v.x - aim.x, v.z - aim.z)).toBeLessThan(8);
    // Halfway: as far toward the sea to the cliff's edge (where the ground is 3 m below it) as
    // landward to Lighthouse Road, within a third, and both well past its reach.
    const y = world.ground(v.x, v.z, 1e4).y;
    let cliff = 0,
      road = 0;
    while (world.ground(v.x + s.x * cliff, v.z + s.z * cliff, 1e4).y > y - 3) cliff += 0.5;
    while (!world.roadAt(v.x - s.x * road, v.z - s.z * road)) road += 0.5;
    expect(Math.min(cliff, road)).toBeGreaterThan(reach('apache') + 5);
    expect(cliff / road).toBeGreaterThan(0.75);
    expect(cliff / road).toBeLessThan(1.33);
    // Facing the tower: forward is (−sin yaw, −cos yaw).
    const to = { x: light.tower.x - v.x, z: light.tower.z - v.z };
    expect((-Math.sin(v.yaw) * to.x - Math.cos(v.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.95);
  });

  it.each(['community-gyro', 'fort-gyro', 'corte-madera-gyro', 'duxbury-gyro'])('gives %s a level, clear lane 120 m long for its takeoff run', (id) => {
    const v = layout.vehicles.find((w) => w.id === id)!;
    const y = world.ground(v.x, v.z, 1e4).y;
    const fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw);
    const half = (specs.gyro as PlaneSpec).gyro!.radius;
    for (let d = 0; d <= 120; d += 5)
      for (const side of [-half, 0, half]) {
        const x = v.x + fx * d + fz * side,
          z = v.z + fz * d - fx * side;
        const g = world.ground(x, z, 1e4).y;
        expect(Math.abs(g - y), `${d} m, ${side}`).toBeLessThan(1.5);
        expect(world.solid(x, z, 1, g + 0.2, g + 3), `${d} m, ${side}`).toBeNull();
        expect(forest.clutter(x, z, 1.5), `${d} m, ${side}`).toBe(false);
        expect(lighthouseClear(light, x, z, 1.5), `${d} m, ${side}`).toBe(true);
      }
  });

  it("stands Redwood High's MD 500 on the open ground south of the school's grove, clear of its trees", () => {
    const v = layout.vehicles.find((w) => w.id === 'redwood-heli')!;
    const stand = project(37.93731, -122.5242);
    expect(Math.hypot(v.x - stand.x, v.z - stand.z)).toBeLessThan(10);
    for (const trunk of forest.trunks(v.x, v.z, 15)) expect(Math.hypot(trunk.x - v.x, trunk.z - v.z)).toBeGreaterThanOrEqual(15);
  });

  it("stands Corte Madera Town Park's gyrocopter at the north end of the east field, along a lane 175 m long", () => {
    const v = layout.vehicles.find((w) => w.id === 'corte-madera-gyro')!;
    const stand = project(37.92783, -122.52295);
    expect(Math.hypot(v.x - stand.x, v.z - stand.z)).toBeLessThan(10);
    // Down the field: forward (−sin yaw, −cos yaw) points south (+z) more than across.
    expect(-Math.cos(v.yaw)).toBeGreaterThan(0.9);
    const y = world.ground(v.x, v.z, 1e4).y;
    const fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw);
    const half = (specs.gyro as PlaneSpec).gyro!.radius;
    for (let d = 0; d <= 175; d += 5)
      for (const side of [-half, 0, half]) {
        const x = v.x + fx * d + fz * side,
          z = v.z + fz * d - fx * side;
        const g = world.ground(x, z, 1e4).y;
        expect(Math.abs(g - y), `${d} m, ${side}`).toBeLessThan(1.5);
        expect(world.solid(x, z, 1, g + 0.2, g + 3), `${d} m, ${side}`).toBeNull();
        expect(forest.clutter(x, z, 1.5), `${d} m, ${side}`).toBe(false);
      }
  });

  it('rests each helicopter and gyrocopter level without crashing', () => {
    for (const place of places)
      for (const [id, model] of place.ids) {
        const v = layout.vehicles.find((w) => w.id === id)!;
        const spec = specs[model] as PlaneSpec;
        const p: Plane = spec.rotor ? new Helicopter(spec) : spec.gyro ? new Gyro(spec) : new Plane(spec);
        p.place(world, v.x, v.z, v.yaw);
        p.body.wake();
        for (let t = 0; t < 2; t += 1 / 120) p.step(1 / 120, world);
        expect(p.crashed, id).toBe(false);
        expect(Math.abs(Math.asin(p.body.forward.y)), id).toBeLessThan((4 * Math.PI) / 180);
      }
  });
});

describe('the jet pack racks around town', () => {
  const racks = layout.jetpackRacks!;
  const R = 1.5;
  const map = activityMap(world, layout);
  const story = storyMap(world, layout, garageSpots(world), townSafeAreas(world));
  const people: { x: number; z: number }[] = [map.maya, map.gio, map.lou, map.dana, map.ruiz, map.ortiz, map.mara, map.jo, map.wren, map.kestrel, map.swift, ...Object.values(story.characters)];
  const furniture = [...streetlightSpots(world), ...shopSpots(world), ...garageSpots(world).map((g) => g.sign)];

  it('stands one at the airfield and one near each of the places', () => {
    expect(racks.map((r) => r.name)).toEqual(['Richardson Bay Airfield', ...jetpackPlaces.map((p) => p.name)]);
    expect(jetpackPlaces.map((p) => p.name)).toEqual([
      'Downtown',
      'Old Mill Elementary',
      'Edna Maguire Elementary',
      'Tam Valley Elementary',
      'Strawberry Point School',
      'Mill Valley Middle School',
      'Tamalpais High School',
      'Sycamore Park',
      'Boyle Park',
      'Horse Hill',
      'Angel Island',
      'Hawk Hill',
      'Gardner Lookout',
    ]);
    for (const p of jetpackPlaces) {
      const r = racks.find((r) => r.name === p.name)!;
      expect(Math.hypot(r.x - p.near.x, r.z - p.near.z), p.name).toBeLessThanOrEqual(p.within);
    }
    expect(world.ground(racks[11].x, racks[11].z, 1e4).y).toBeGreaterThan(220);
  });

  it.each(['Richardson Bay Airfield', ...jetpackPlaces.map((p) => p.name)])("stands %s's on open, level ground, clear of everything", (name) => {
    const r = racks.find((r) => r.name === name)!;
    const y = world.ground(r.x, r.z, 1e4).y;
    expect(y).toBeGreaterThan(world.waterLevel + 0.5);
    for (let k = 0; k < 16; k++) {
      const x = r.x + Math.cos((k * Math.PI) / 8) * R,
        z = r.z + Math.sin((k * Math.PI) / 8) * R;
      expect(Math.abs(world.ground(x, z, 1e4).y - y), `level at ${k}`).toBeLessThanOrEqual(0.4);
      expect(world.roadAt(x, z), `road at ${k}`).toBeFalsy();
    }
    expect(world.onRunway(r.x, r.z)).toBe(false);
    expect(world.solid(r.x, r.z, R, y + 0.2, y + 2)).toBeNull();
    expect(forest.clutter(r.x, r.z, R)).toBe(false);
    for (const piece of parks.pieces) expect(Math.hypot(piece.x - r.x, piece.z - r.z), piece.kind).toBeGreaterThan(R);
    for (const f of furniture) expect(Math.hypot(f.x - r.x, f.z - r.z), 'street furniture').toBeGreaterThan(1.5);
    for (const v of layout.vehicles) expect(Math.hypot(v.x - r.x, v.z - r.z), v.id).toBeGreaterThan(reach(v.model) + 1.5);
    for (const who of people) if (who !== map.swift) expect(Math.hypot(who.x - r.x, who.z - r.z), 'person').toBeGreaterThan(R);
    for (const other of racks) if (other !== r) expect(Math.hypot(other.x - r.x, other.z - r.z), other.name).toBeGreaterThan(50);
    for (const c of courses) if (c.target) expect(Math.hypot(c.target.x - r.x, c.target.z - r.z), c.id).toBeGreaterThan(c.target.radius + R);
  });
});

describe("room on Richardson Bay Airfield's apron", () => {
  const arrival = layout.places.find((p) => p.name === 'Richardson Bay Airfield')!.place;
  const map = activityMap(world, layout);
  const from = (q: { x: number; z: number }) => Math.hypot(q.x - arrival.x, q.z - arrival.z);
  const vehicle = (id: string) => layout.vehicles.find((v) => v.id === id)!;

  it('lines up the helicopters behind the fighters and the road vehicles beside them, facing the runway', () => {
    const frame = baseFrame(world.airfield);
    const spot = (id: string) => {
      const v = vehicle(id);
      expect(Math.abs(frame.turn(v.yaw)), id).toBeLessThan(0.001);
      return frame.local(v.x, v.z);
    };
    const cars = ['suv', 'rb-humvee-0', 'rb-humvee-1'].map(spot);
    const helicopters = ['heli', 'rb-apache-0', 'rb-apache-1'].map(spot);
    for (const p of [...cars, ...helicopters]) expect(p.s).toBeCloseTo(cars[0].s, 1);
    expect(cars[0].s - spot('jet').s).toBeGreaterThan(18);
    for (const i of [0, 1]) {
      expect(cars[i + 1].t - cars[i].t).toBeCloseTo(6, 1);
      expect(helicopters[i + 1].t - helicopters[i].t).toBeCloseTo(21, 1);
      const fighter = spot('rb-f16-' + i);
      expect(fighter.t).toBeCloseTo(helicopters[i + 1].t, 1);
      expect(fighter.s).toBeCloseTo(spot('gyro').s, 1);
    }
  });

  it('leaves a 12 m center aisle between the gate and taxiway', () => {
    const frame = baseFrame(world.airfield);
    const [, , back] = world.airfield.apron;
    const rear = frame.local(back.x, back.z).s;
    for (const v of layout.vehicles) {
      const { t, s } = frame.local(v.x, v.z);
      if (s > rear || s < rear - 70) continue;
      expect(Math.abs(t) - reach(v.model), v.id).toBeGreaterThan(6);
    }
    const rack = layout.jetpackRacks![0];
    expect(frame.local(rack.x, rack.z).t).toBeGreaterThan(6);
  });

  it('has only the Iskra within 15 m of where you arrive', () => {
    expect(layout.vehicles.filter((v) => from(v) < 15).map((v) => v.id)).toEqual(['jet']);
    for (const q of [layout.jetpackRacks![0], map.swift, map.kestrel]) expect(from(q)).toBeGreaterThanOrEqual(15);
    expect(from(vehicle('suv'))).toBeLessThan(30);
  });

  it("lands you clear of the Iskra's wing, ahead of it, still in reach of its cockpit step", () => {
    const jet = vehicle('jet');
    const spec = specs.jet as PlaneSpec;
    // Where you land in the jet's own frame: ahead along its nose, and out to its right.
    const dx = arrival.x - jet.x,
      dz = arrival.z - jet.z;
    const ahead = -dx * Math.sin(jet.yaw) - dz * Math.cos(jet.yaw),
      right = dx * Math.cos(jet.yaw) - dz * Math.sin(jet.yaw);
    // The wing's leading edge is 0.75 m ahead of the middle at its root; you stand well ahead
    // of it, not under it at waist height.
    expect(ahead).toBeGreaterThan(0.75 + 1.5);
    expect(ahead).toBeLessThan(spec.length / 2);
    // Beside the fuselage on the cockpit step's side, close enough to get in (3 m).
    expect(right).toBeLessThan(-1.2);
    const step = { ahead: -spec.eye[2], right: -(0.9 + 0.65) };
    expect(Math.hypot(ahead - step.ahead, right - step.right)).toBeLessThan(2.5);
  });

  it('spreads the helicopter, gyrocopter and rack at least 12 m apart', () => {
    const spots = [vehicle('heli'), vehicle('gyro'), layout.jetpackRacks![0]];
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z), `${i} ${j}`).toBeGreaterThanOrEqual(12);
  });
});

describe("Richardson Bay Airfield's Hercules", () => {
  it('is the Cal Fire tanker, with the ramp and hold and no gun; Spooky is only at the air base (specs/27-cargo-plane.md)', () => {
    const herc = layout.vehicles.find((v) => v.id === 'cargo')!;
    expect(herc.model).toBe('tanker');
    const tanker = specs.tanker as PlaneSpec;
    expect(tanker.name).toBe('C-130 Cal Fire tanker');
    expect(tanker.ramp).toBeDefined();
    expect(tanker.hold).toBeDefined();
    expect(tanker.gun).toBeUndefined();
    expect(tanker.retardant).toBeDefined();
    expect(tanker.livery).toBe('calfire');
    expect(specs.spooky.retardant).toBeUndefined();
    expect('cargo' in specs).toBe(false);
    expect(layout.vehicles.filter((v) => v.model === 'spooky').map((v) => v.id)).toEqual(['base-spooky']);
  });
});

describe("Richardson Bay Airfield's windsock", () => {
  const field = world.airfield;
  const frame = baseFrame(field);
  const [a, b] = field.centerline;
  const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const socks = allAirfieldProps(world).filter((p) => p.kind === 'windsock' && Math.hypot(p.x - middle.x, p.z - middle.z) < 450);
  const hercules = specs.spooky.wingspan / 2;

  it('stands in the grass, where a Hercules taxis and rolls past it with 2 m to spare', () => {
    expect(socks).toHaveLength(1);
    const sock = socks[0];
    for (const way of [field.centerline, ...field.taxiways])
      for (let i = 1; i < way.length; i++) expect(closestOnSegment(sock.x, sock.z, way[i - 1], way[i]).distance).toBeGreaterThan(hercules + 2);
    // Between the runway and the apron's side of the field.
    expect(frame.local(sock.x, sock.z).s).toBeGreaterThan(field.width / 2);
  });

  it("is out of every apron airplane's way straight to the runway", () => {
    const at = frame.local(socks[0].x, socks[0].z);
    for (const v of layout.vehicles) {
      const s = specs[v.model];
      const p = frame.local(v.x, v.z);
      if (s.kind !== 'plane' || s.rotor || Math.abs(p.t) > 200 || p.s < 0 || p.s > 250) continue;
      expect(Math.abs(p.t - at.t), v.id).toBeGreaterThan(s.wingspan / 2 + 2);
    }
  });
});

// specs/03-mill-valley-map.md#bridge-decks: a sidewalk isn't road and reads as level ground, but a
// vehicle parked there sits inside the railings (the RS Tron faced West Blithedale's).
describe('vehicles parked around the map', () => {
  const decks = world.edges.filter((e) => e.deck && e.points.length >= 2);
  const fromDeck = (x: number, z: number) =>
    Math.min(
      ...decks.flatMap((e) =>
        e.points.slice(1).map((b, i) => closestOnSegment(x, z, e.points[i], b).distance - (e.width / 2 + (e.shoulder ?? 0) + (e.sidewalk ?? 0))),
      ),
    );

  it('keep their whole length off every bridge deck and the ground beneath it', () => {
    // The trail pickup stands where the time trial starts, on the fire road (over its little bridge), facing up it.
    const parked = layout.vehicles.filter((v) => v.id !== 'pickup' && specs[v.model].kind !== 'boat');
    const on = parked.filter((v) => fromDeck(v.x, v.z) < reach(v.model)).map((v) => `${v.id} ${fromDeck(v.x, v.z).toFixed(1)} m`);
    expect(on).toEqual([]);
  });

  it('give the trailhead RS Tron a clear run of 12 m towards the trailhead, the way it faces (specs/51-rs-tron.md)', () => {
    const v = layout.vehicles.find((s) => s.id === 'rstron')!;
    // Parked facing the trailhead: forward is back along its yaw.
    const fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw);
    const blocked: string[] = [];
    for (let s = 1; s <= 12; s += 0.5) {
      const x = v.x + fx * s,
        z = v.z + fz * s,
        y = world.ground(x, z, 1e4).y;
      if (world.solid(x, z, 0.6, y + 0.3, y + 1.4) || forest.trunks(x, z, 0.6).length) blocked.push(`${s} m`);
    }
    expect(blocked).toEqual([]);
  });

  it('park two mountain bikes at the foot of the Canopy Line Trail, on the ground and off the landing deck (specs/55-muir-woods.md#the-course)', () => {
    const landing = world.muirWoods!.course!.decks.at(-1)!;
    const foot = world.muirWoods!.canopyTrail[0];
    const bikes = layout.vehicles.filter((v) => v.id.startsWith('canopy-bike'));
    expect(bikes.map((b) => b.model)).toEqual(['mountainBike', 'mountainBike']);
    for (const b of bikes) {
      expect(Math.hypot(b.x - foot.x, b.z - foot.z)).toBeLessThan(10);
      expect(world.muirWoods!.course!.onDeck(landing, b.x, b.z, 1)).toBe(false);
      expect(world.ground(b.x, b.z, 1e4).y).toBeCloseTo(world.terrain.heightAt(b.x, b.z), 1);
    }
  });

  it('leave the RS Tron and the trailhead bikes on the ground by the Old Railroad Grade', () => {
    for (const id of ['rstron', 'mountainBike', 'dirtBike']) {
      const v = layout.vehicles.find((s) => s.id === id)!;
      expect(fromDeck(v.x, v.z), id).toBeGreaterThan(reach(v.model));
    }
  });
});

it('parks the rig on the rear 10 m of apron, facing the gate from the hangar side', () => {
  const rigs = layout.vehicles.filter(v => v.model === 'transporter' && v.id === 'transporter');
  expect(rigs).toHaveLength(1);
  const truck = rigs[0];
  const frame = baseFrame(world.airfield);
  const back = world.airfield.apron[2];
  const rearEdge = frame.local(back.x, back.z).s;
  const checkRearApron = (x: number, z: number) => {
    const inset = rearEdge - frame.local(x, z).s;
    expect(inset).toBeGreaterThan(0);
    expect(inset).toBeLessThan(10);
    expect(world.ground(x, z, 1e4).surface).toBe('pavement');
  };
  expect(frame.local(truck.x, truck.z).t).toBeLessThan(-11);
  expect(-Math.sin(truck.yaw) * frame.u.x - Math.cos(truck.yaw) * frame.u.z).toBeCloseTo(1);
  for (let s = -18; s <= 16; s++) {
    const x = truck.x - Math.sin(truck.yaw) * s, z = truck.z - Math.cos(truck.yaw) * s;
    for (const d of [-1.35, 1.35]) checkRearApron(x + Math.cos(truck.yaw) * d, z - Math.sin(truck.yaw) * d);
    expect(world.solid(x, z, 1.35, world.airfield.apronElevation, world.airfield.apronElevation + 4.2)).toBeFalsy();
    for (const other of layout.vehicles) if (other !== truck)
      expect(Math.hypot(other.x - x, other.z - z), other.id).toBeGreaterThan(4);
  }
});
