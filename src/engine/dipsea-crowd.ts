// The Dipsea's big day in town, drawn (specs/60-dipsea.md#the-start): the gates and their painted
// lines, the crowd behind the start, along Throckmorton Avenue and at the sea, the barricades, the
// runners still waiting who are too many to animate, and the confetti. Spectators share a few
// looks, each baked into a few still poses drawn many times over, and hop about between them.
import { BoundingBox, Entity, Mat4, Quat, Vec3, type AppBase, type Mesh } from 'playcanvas';
import { Animator, type Gesture } from '../gameplay/animation';
import { bodyRig, jointFrames } from '../gameplay/ik';
import { V3 } from '../physics/math';
import { posedPerson } from '../gameplay/skinning';
import type { DipseaDay } from '../gameplay/dipsea-day';
import type { DipseaCourse, Racer } from '../gameplay/dipsea';
import { dipseaBarricades, gateWidth, waterCrew, type Fan } from '../gameplay/dipsea-crowd';
import type { MillValley, Point } from '../world/map';
import { MeshData } from '../world/lowpoly';
import { crewLook, crewLooks, fanLook, fanLooks, fanSignModel, gateModel, gateSize, lineModel, racerLook, racerLookKey, waterTableModel, type GateKind } from '../world/models/dipsea';
import type { PersonLook } from '../world/models/types';
import { sawhorseMesh } from './halloween-street-actors';
import { Instances } from './instances';
import { glowMaterial, lowPolyMaterial, meshEntity, toMesh } from './meshes';
import { personModelFor } from './person-models';

const rules = {
  /** How far off the crowd and the gates are drawn, m, and the crowd with less detail. */
  reach: 170,
  short: 110,
  gates: 900,
  /** The water tables are drawn this near, m. */
  tables: 260,
  /** The barricades are drawn until you're this far past the park. */
  barricades: 220,
  /** Somebody this near the camera isn't drawn, m. */
  inFace: 1,
  /** How near you they go wild, m, and for how long after the start, s. */
  wild: 45,
  sendOff: 14,
  /** A frame of a pose lasts this long, s, and a hop. */
  beat: 0.196,
  hop: 0.17,
  /** Poses made a frame, so the crowd coming doesn't stall it. */
  perFrame: 3,
  confetti: { pieces: 420, lasts: 7 },
};

/** The still poses each look is baked into. */
const poses: { gesture?: Gesture; at: number }[] = [
  { at: 1.3 },
  ...[0, 1, 2, 3].map((k) => ({ gesture: 'cheer' as const, at: 1 + k * (Math.PI / 16) })),
  { gesture: 'wave', at: 1 },
  { gesture: 'wave', at: 1 + Math.PI / 9 },
];
const stand = 0,
  cheer = 1,
  wave = 5;

const m4 = new Mat4(),
  q = new Quat(),
  pos = new Vec3(),
  one = new Vec3(1, 1, 1),
  size = new Vec3(),
  up = new Vec3(0, 1, 0);

/** One look in one pose. */
function baked(key: string, look: PersonLook, pose: (typeof poses)[number]): MeshData {
  const model = personModelFor(key, look);
  const animator = new Animator(bodyRig(model), 1);
  const still = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: model.height, yaw: 0, gesture: pose.gesture };
  let p = animator.update(0, still);
  for (let t = 0; t < pose.at; t += 0.05) p = animator.update(Math.min(0.05, pose.at - t), still);
  return posedPerson(model, p);
}

/** A volunteer holding a cup out to the runners. */
function crewMesh(i: number): MeshData {
  const look = crewLook(i),
    model = personModelFor(`dipsea-crew-${i}`, look),
    rig = bodyRig(model);
  const animator = new Animator(rig, 1);
  const still = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: model.height, yaw: 0, gesture: 'point' as const };
  let p = animator.update(0, still);
  for (let t = 0; t < 1.5; t += 0.05) p = animator.update(0.05, still);
  const mesh = posedPerson(model, p);
  const arm = jointFrames(rig.bones, p).rightForearm;
  const hand = arm.origin.add(arm.rotation.rotate(new V3(0, -rig.lower - 0.03, 0)));
  mesh.cylinder([hand.x, hand.y - 0.03, hand.z], [hand.x, hand.y + 0.07, hand.z], 0.03, 0.04, 8, 0xf4f1ea);
  return mesh;
}

/** A scrap of confetti. */
function scrap(color: number): MeshData {
  const m = new MeshData();
  m.box(0, 0, 0, 0.13, 0.012, 0.09, color);
  return m;
}

interface Batch {
  entity: Entity;
  draw: Instances;
}

export class DipseaCrowd {
  private readonly root = new Entity('Dipsea crowd');
  private readonly batches = new Map<string, Batch>();
  /** What's still to be baked. */
  private queue: { key: string; make: () => MeshData }[] = [];
  private gates: { entity: Entity; at: Point }[] | null = null;
  private barricades: Entity | null = null;
  private tables: { entity: Entity; at: Point }[] | null = null;
  private signsFor = '';
  private lastPhase: DipseaDay['phase'] = 'off';
  private confetti: { age: number; kind: GateKind; pieces: { at: Vec3; v: Vec3; spin: number; color: number }[] } | null = null;
  private time = 0;
  /** How many spectators are drawn now, for checks in the browser. */
  drawn = 0;
  /** How many gates stand, for the same. */
  get gatesUp() {
    return this.gates?.length ?? 0;
  }

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly day: DipseaDay,
    private readonly course: () => DipseaCourse | null,
  ) {
    app.root.addChild(this.root);
  }

  /**
   * Draws it all. `detail` is how far the graphics level draws; `animated` tells which of the
   * waiting runners are drawn in full already.
   */
  update(dt: number, eye: { x: number; y: number; z: number }, detail: number, animated: (r: Racer) => boolean) {
    this.time += dt;
    const { day } = this;
    const up = day.gateUp();
    const june = up ? day.june() : null;
    const near = june !== null && Math.hypot(june.x - eye.x, june.z - eye.z) < rules.gates;
    if (day.race || near || this.gates) this.dress(up, eye);
    // Ready by the time you've picked a runner.
    const wanted = day.race !== null || (june !== null && Math.hypot(june.x - eye.x, june.z - eye.z) < 60);
    if (wanted) this.prepare();
    else if (this.batches.size || this.queue.length) this.clear();
    for (let i = 0; i < rules.perFrame && this.queue.length; i++) {
      const { key, make } = this.queue.shift()!;
      this.batch(key, make());
    }
    this.people(eye, detail, animated);
    this.throw(dt);
  }

  private batch(key: string, data: MeshData | Mesh) {
    const entity = new Entity(`Dipsea ${key}`);
    const mesh = data instanceof MeshData ? toMesh(this.app.graphicsDevice, data) : data;
    const draw = new Instances(this.app, mesh, lowPolyMaterial());
    entity.addComponent('render', { meshInstances: [draw.instance], castShadows: false, receiveShadows: true });
    this.root.addChild(entity);
    this.batches.set(key, { entity, draw });
  }

  /** Lines up every look and pose, the signs, the runners waiting and the confetti. */
  private prepare() {
    const add = (key: string, make: () => MeshData) => {
      if (!this.batches.has(key) && !this.queue.some((w) => w.key === key)) this.queue.push({ key, make });
    };
    if (!this.batches.has('fan-0-0') && !this.queue.length) {
      for (let p = 0; p < poses.length; p++) for (let i = 0; i < fanLooks; i++) add(`fan-${i}-${p}`, () => baked(`dipsea-fan-${i}`, fanLook(i), poses[p]));
      confettiColors.forEach((c, i) => add(`confetti-${i}`, () => scrap(c)));
      for (let i = 0; i < crewLooks; i++) add(`crew-${i}`, () => crewMesh(i));
    }
    const race = this.day.race;
    if (!race) return;
    if (this.signsFor !== race.runner.id) {
      this.signsFor = race.runner.id;
      for (const key of ['sign-0', 'sign-1', 'sign-2', 'sign-3']) this.drop(key);
      const first = race.runner.name.split(' ')[0].toUpperCase();
      [['GO', first], ['DIPSEA', 'DAY'], [first], ['SEE YOU', 'AT THE SEA']].forEach((words, i) => add(`sign-${i}`, () => fanSignModel(words, [0xd9432f, 0x1f5fae, 0x2f7d4f, 0x7b4ea7][i])));
    }
    for (const r of race.waitingRunners) {
      const key = racerLookKey(r.bib, r.sex, r.age);
      add(`wait-${key}`, () => baked(`dipsea-${key}`, racerLook(key), poses[stand]));
    }
  }

  private drop(key: string) {
    const b = this.batches.get(key);
    if (!b) return;
    b.entity.destroy();
    b.draw.destroy();
    this.batches.delete(key);
  }

  private clear() {
    for (const key of [...this.batches.keys()]) this.drop(key);
    this.queue = [];
    this.signsFor = '';
    this.confetti = null;
  }

  private people(eye: { x: number; y: number; z: number }, detail: number, animated: (r: Racer) => boolean) {
    this.drawn = 0;
    if (!this.batches.size) return;
    const { race, phase } = this.day;
    for (const b of this.batches.values()) b.draw.clear();
    const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
    const put = (key: string, x: number, y: number, z: number, yaw: number) => {
      const b = this.batches.get(key);
      if (!b) return false;
      m4.setTRS(pos.set(x, y, z), q.setFromAxisAngle(up, (yaw * 180) / Math.PI), one);
      b.draw.push(m4);
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
      box.z0 = Math.min(box.z0, z);
      box.z1 = Math.max(box.z1, z);
      return true;
    };
    if (race) {
      const you = race.at,
        reach = detail > 3000 ? rules.reach : rules.short;
      const sendOff = phase === 'countdown' || race.sinceStart < rules.sendOff;
      for (const f of this.day.fans) {
        const d = Math.hypot(f.x - eye.x, f.z - eye.z);
        if (d > reach || d < rules.inFace) continue;
        if (this.fan(f, sendOff && f.part === 'start' ? true : Math.hypot(f.x - you.x, f.z - you.z) < rules.wild, put)) this.drawn++;
      }
      for (const t of race.course.tables) {
        if (Math.hypot(t.x - eye.x, t.z - eye.z) > reach) continue;
        waterCrew(t).forEach((p, i) => {
          // Turned to whoever's next, and leaning in as they come.
          const off = Math.atan2(-(you.x - p.x), -(you.z - p.z)) - p.yaw;
          const turn = Math.atan2(Math.sin(off), Math.cos(off));
          put(`crew-${i % crewLooks}`, p.x, this.world.ground(p.x, p.z, 1e4).y, p.z, p.yaw + Math.max(-0.9, Math.min(0.9, turn)));
        });
      }
      for (const r of race.waitingRunners) {
        if (animated(r) || Math.hypot(r.x - eye.x, r.z - eye.z) > reach) continue;
        put(`wait-${racerLookKey(r.bib, r.sex, r.age)}`, r.x, this.height(r), r.z, r.yaw);
      }
    }
    // The batches are culled whole, by the box round everybody.
    const aabb = new BoundingBox(new Vec3((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2 + 1.3, (box.z0 + box.z1) / 2), new Vec3((box.x1 - box.x0) / 2 + 1, (box.y1 - box.y0) / 2 + 2, (box.z1 - box.z0) / 2 + 1));
    for (const [key, b] of this.batches) {
      if (key.startsWith('confetti')) continue;
      b.draw.flush();
      b.entity.enabled = b.draw.count > 0;
      if (b.draw.count) {
        b.entity.render!.customAabb = aabb;
        b.entity.render!.castShadows = detail > 3000;
      }
    }
  }

  private readonly heights = new WeakMap<Point, number>();
  private height(p: Point) {
    let y = this.heights.get(p);
    if (y === undefined || !('seed' in p)) this.heights.set(p, (y = this.world.ground(p.x, p.z, 1e4).y));
    return y;
  }

  /** One spectator: how wild, and which pose at this moment. */
  private fan(f: Fan, wild: boolean, put: (key: string, x: number, y: number, z: number, yaw: number) => boolean) {
    const look = f.seed % fanLooks,
      beat = Math.floor(this.time / rules.beat + (f.seed % 41) * 0.37),
      holds = f.seed % 9 === 4,
      waves = f.seed % 4 === 1;
    let pose = stand;
    // Some keep it up between runners.
    if (holds) pose = cheer + (f.seed % 2);
    else if (wild || Math.sin(this.time * 0.5 + f.seed) > 0.75) pose = waves ? wave + (Math.floor(beat / 2) % 2) : cheer + (beat % 4);
    const hop = wild && f.seed % 3 !== 0 && !holds ? Math.abs(Math.sin(this.time * (5.2 + (f.seed % 7) * 0.22) + f.seed)) * rules.hop : 0;
    const y = this.height(f) + hop;
    if (!put(`fan-${look}-${pose}`, f.x, y, f.z, f.yaw + Math.sin(this.time * 0.7 + f.seed) * 0.12)) return false;
    if (holds) put(`sign-${Math.floor(f.seed / 9) % 4}`, f.x, y - 1.75 + fanLook(look).height + (wild ? Math.sin(this.time * 7 + f.seed) * 0.05 : 0), f.z, f.yaw);
    return true;
  }

  /** The gates on race mornings, and the barricades while it's run. */
  private dress(up: boolean, eye: Point) {
    const course = this.course();
    if (!course) return;
    const device = this.app.graphicsDevice;
    if (up && !this.gates)
      this.gates = (['start', 'finish'] as const).map((kind) => {
        const s = kind === 'start' ? course.gate : course.length;
        const at = course.main.at(s, 0),
          way = course.main.way(s),
          yaw = Math.atan2(way.dx, way.dz),
          wide = gateWidth(course, kind);
        const y = this.world.ground(at.x, at.z, 1e4).y;
        const entity = new Entity(`Dipsea ${kind} gate`);
        const { body, lights } = gateModel(kind, wide);
        entity.addChild(meshEntity(device, 'Gate', body));
        entity.addChild(meshEntity(device, 'Bulbs', lights, { castShadows: false, receiveShadows: false, material: glowMaterial() }));
        // The line, on the street as it lies.
        const [c, n] = [Math.cos(yaw), Math.sin(yaw)];
        const line = lineModel(course.main.half(s) * 2, (x, z) => this.world.ground(at.x + x * c + z * n, at.z - x * n + z * c, 1e4).y - y + 0.02);
        entity.addChild(meshEntity(device, 'Line', line, { castShadows: false }));
        entity.setPosition(at.x, y, at.z);
        entity.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
        this.root.addChild(entity);
        return { entity, at };
      });
    else if (!up && this.gates) {
      for (const g of this.gates) g.entity.destroy();
      this.gates = null;
    }
    for (const g of this.gates ?? []) g.entity.enabled = Math.hypot(g.at.x - eye.x, g.at.z - eye.z) < rules.gates;
    const closed = this.day.race !== null;
    if (closed && !this.barricades) {
      const one = sawhorseMesh(),
        all = new MeshData();
      for (const b of dipseaBarricades(course, this.world.edges)) {
        const y = this.world.ground(b.x, b.z, 1e4).y,
          c = Math.cos(b.yaw),
          n = Math.sin(b.yaw);
        all.append(one, ([x, h, z]) => [b.x + x * c + z * n, y + h, b.z - x * n + z * c], ([x, h, z]) => [x * c + z * n, h, -x * n + z * c]);
      }
      this.barricades = meshEntity(device, 'Dipsea barricades', all);
      this.root.addChild(this.barricades);
    } else if (!closed && this.barricades) {
      this.barricades.destroy();
      this.barricades = null;
    }
    if (closed && !this.tables)
      this.tables = course.tables.map((t) => {
        const entity = meshEntity(device, `Water at ${t.name}`, waterTableModel());
        entity.setPosition(t.x, this.world.ground(t.x, t.z, 1e4).y, t.z);
        entity.setEulerAngles(0, (t.yaw * 180) / Math.PI, 0);
        this.root.addChild(entity);
        return { entity, at: t };
      });
    else if (!closed && this.tables) {
      for (const t of this.tables) t.entity.destroy();
      this.tables = null;
    }
    for (const t of this.tables ?? []) t.entity.enabled = Math.hypot(t.at.x - eye.x, t.at.z - eye.z) < rules.tables;
    if (this.barricades) this.barricades.enabled = this.day.race!.you.s < course.park + rules.barricades;
  }

  /** Confetti from the gate's towers and header as your group goes, and as you come home. */
  private throw(dt: number) {
    const { race, phase } = this.day;
    const go = phase === 'run' && this.lastPhase === 'countdown',
      home = phase === 'over' && this.lastPhase === 'run';
    this.lastPhase = phase;
    const course = this.course();
    if (race && course && (go || home)) {
      const kind = go ? 'start' : 'finish',
        s = go ? course.gate : course.length,
        half = gateWidth(course, kind) / 2,
        way = course.main.way(s),
        y = this.world.ground(course.main.at(s, 0).x, course.main.at(s, 0).z, 1e4).y;
      let n = 1;
      const rnd = () => ((n = Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
      this.confetti = {
        age: 0,
        kind,
        pieces: Array.from({ length: rules.confetti.pieces }, (_, i) => {
          // Two in three from the towers, up and in; the rest along the top.
          const tower = i % 3 < 2,
            side = i % 2 ? 1 : -1;
          const p = course.main.at(s, tower ? side * half : (rnd() * 2 - 1) * half);
          const across = tower ? -side * (1 + rnd() * 5) : (rnd() - 0.5) * 3,
            // At the finish, on over you as you slow.
            along = home ? 3 + rnd() * 17 : (rnd() - 0.6) * 8;
          return {
            at: new Vec3(p.x, y + (tower ? gateSize.clear : gateSize.tall), p.z),
            v: new Vec3(-way.dz * across + way.dx * along, (home ? 1 : 5) + rnd() * (home ? 5 : 7), way.dx * across + way.dz * along),
            spin: rnd() * 100,
            color: Math.floor(rnd() * confettiColors.length),
          };
        }),
      };
    }
    if (!race) this.confetti = null;
    const c = this.confetti;
    for (let i = 0; i < confettiColors.length; i++) this.batches.get(`confetti-${i}`)?.draw.clear();
    if (c && (c.age += dt) < rules.confetti.lasts) {
      const t = c.age,
        slow = (1 - Math.exp(-1.6 * t)) / 1.6;
      for (const p of c.pieces) {
        const b = this.batches.get(`confetti-${p.color}`);
        if (!b) continue;
        // Thrown, soon slowed by the air, then fluttering down.
        const fall = 1.5 * Math.max(0, t - 0.5);
        const flutter = Math.sin(t * 5 + p.spin) * 0.25 * Math.min(1, t);
        pos.set(p.at.x + p.v.x * slow + flutter, p.at.y + p.v.y * slow - fall, p.at.z + p.v.z * slow + flutter * 0.6);
        if (pos.y < this.world.terrain.heightAt(pos.x, pos.z)) continue;
        const left = Math.min(1, (rules.confetti.lasts - t) / 1.2);
        m4.setTRS(pos, q.setFromEulerAngles(t * 300 + p.spin * 40, p.spin * 70, t * 210 + p.spin * 10), size.set(left, left, left));
        b.draw.push(m4);
      }
    }
    for (let i = 0; i < confettiColors.length; i++) {
      const b = this.batches.get(`confetti-${i}`);
      if (!b) continue;
      b.draw.flush();
      b.entity.enabled = b.draw.count > 0;
      const first = c?.pieces[0].at;
      if (first) b.entity.render!.customAabb = new BoundingBox(first.clone(), new Vec3(22, 18, 22));
    }
  }
}

const confettiColors = [0xe04f3a, 0xf2c14e, 0x2d6fb8, 0x2f9e6b, 0xf4f1ea, 0xe07bb0];
