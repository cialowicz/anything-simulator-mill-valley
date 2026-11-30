// Draws Webshot's webs (specs/37-superheroes.md): cocoons on whatever is tied up, nets
// over webbed cars' windshields, swing lines, and strands left by web shots for a moment.
import { type AppBase, Entity, type Mesh, Vec3 } from 'playcanvas';
import { wingbladeModel, beamGlowModel, beamModel, cableModel, cocoonModel, webNetModel, webStrandModel } from '../world/models/webs';
import { meshEntity, toMesh } from './meshes';
import type { Traffic } from '../gameplay/traffic';
import type { Wildlife } from '../gameplay/animals';
import type { Monsters } from '../gameplay/monsters';
import type { PoliceForce } from '../gameplay/police';

/** Something tied up: its base, heading, and the cocoon's half width, height and half length. */
export interface Cocoon {
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
  length: number;
}

/** A webbed car: where it is, its heading and pitch, and its size. */
export interface WebbedCar {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  width: number;
  height: number;
  length: number;
}

/** A web line from one point to another. */
export interface Line {
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
}

/** Seconds a web shot's strand hangs in the air. */
const strandTime = 0.35;

/** A pool of entities, shown as many as are needed this frame. */
class Pool {
  private readonly list: Entity[] = [];
  private used = 0;

  constructor(
    private readonly app: AppBase,
    private readonly make: () => Entity,
  ) {}

  next(): Entity {
    let e = this.list[this.used];
    if (!e) {
      e = this.make();
      this.app.root.addChild(e);
      this.list.push(e);
    }
    e.enabled = true;
    this.used++;
    return e;
  }

  /** Hides whatever wasn't used this frame. */
  finish() {
    for (let i = this.used; i < this.list.length; i++) this.list[i].enabled = false;
    this.used = 0;
  }
}

export class WebActors {
  private readonly cocoons: Pool;
  private readonly nets: Pool;
  private readonly lines: Pool;
  private readonly beams: Pool;
  private readonly glows: Pool;
  private readonly cables: Pool;
  private readonly wingblades: Pool;
  private strands: { line: Line; age: number }[] = [];

  constructor(app: AppBase) {
    const device = app.graphicsDevice;
    const cocoon = toMesh(device, cocoonModel()),
      net = toMesh(device, webNetModel()),
      strand = toMesh(device, webStrandModel()),
      beam = toMesh(device, beamModel()),
      glow = toMesh(device, beamGlowModel()),
      cable = toMesh(device, cableModel()),
      wingblade = toMesh(device, wingbladeModel());
    const single = (name: string, mesh: Mesh) => () => meshEntity(device, name, mesh, { castShadows: false });
    this.cocoons = new Pool(app, () => meshEntity(device, 'Cocoon', cocoon));
    this.lines = new Pool(app, single('Web line', strand));
    this.beams = new Pool(app, single('Eye beam', beam));
    this.glows = new Pool(app, single('Beam glow', glow));
    this.cables = new Pool(app, single('Grappling line', cable));
    this.wingblades = new Pool(app, single('Wingblade', wingblade));
    this.nets = new Pool(app, () => {
      // A holder turned with the car, and the net laid over the windshield inside it.
      const holder = new Entity('Webbed car');
      const e = meshEntity(device, 'Web net', net, { castShadows: false });
      holder.addChild(e);
      return holder;
    });
  }

  /** A web shot's strand, left hanging for a moment. */
  shot(line: Line) {
    this.strands.push({ line, age: 0 });
  }

  /** Cocoons, webbed cars and web lines, and Eyeblast's beams (glowing at both ends, flickering). */
  update(
    dt: number,
    cocoons: readonly Cocoon[],
    cars: readonly WebbedCar[],
    lines: readonly Line[],
    beams: readonly Line[] = [],
    cables: readonly Line[] = [],
    wingblades: readonly { position: { x: number; y: number; z: number }; velocity: { x: number; z: number }; spin: number }[] = [],
  ) {
    for (const c of cables) {
      const from = new Vec3(c.from.x, c.from.y, c.from.z),
        to = new Vec3(c.to.x, c.to.y, c.to.z);
      const length = from.distance(to);
      if (length < 0.05) continue;
      const e = this.cables.next();
      e.setPosition(from);
      e.lookAt(to);
      e.setLocalScale(1, 1, length);
    }
    this.cables.finish();
    for (const b of wingblades) {
      const e = this.wingblades.next();
      e.setPosition(b.position.x, b.position.y, b.position.z);
      // Flat, spinning about the up axis as it flies.
      e.setEulerAngles(0, (b.spin * 180) / Math.PI, 0);
    }
    this.wingblades.finish();
    for (const b of beams) {
      const from = new Vec3(b.from.x, b.from.y, b.from.z),
        to = new Vec3(b.to.x, b.to.y, b.to.z);
      const length = from.distance(to);
      if (length < 0.05) continue;
      // eslint-disable-next-line no-restricted-properties -- a purely local shimmer
      const flicker = 0.85 + Math.random() * 0.3;
      const e = this.beams.next();
      e.setPosition(from);
      e.lookAt(to);
      e.setLocalScale(flicker, flicker, length);
      for (const [at, size] of [
        [from, 0.16],
        [to, 0.45],
      ] as const) {
        const g = this.glows.next();
        g.setPosition(at);
        g.setLocalScale(size * flicker, size * flicker, size * flicker);
      }
    }
    this.beams.finish();
    this.glows.finish();
    for (const c of cocoons) {
      const e = this.cocoons.next();
      e.setPosition(c.x, c.y, c.z);
      e.setEulerAngles(0, (c.yaw * 180) / Math.PI, 0);
      e.setLocalScale(c.width, c.height, c.length);
    }
    this.cocoons.finish();
    for (const c of cars) {
      const holder = this.nets.next();
      holder.setPosition(c.x, c.y, c.z);
      holder.setEulerAngles((c.pitch * 180) / Math.PI, (c.yaw * 180) / Math.PI, 0);
      const net = holder.children[0] as Entity;
      // Over the windshield, leaning back.
      net.setLocalPosition(0, c.height * 0.78, -c.length * 0.16);
      net.setLocalEulerAngles(-58, 0, 0);
      const size = c.width * 0.95;
      net.setLocalScale(size, size * 0.75, size);
    }
    this.nets.finish();
    this.strands = this.strands.filter((s) => (s.age += dt) < strandTime);
    for (const l of [...lines, ...this.strands.map((s) => s.line)]) {
      const from = new Vec3(l.from.x, l.from.y, l.from.z),
        to = new Vec3(l.to.x, l.to.y, l.to.z);
      const length = from.distance(to);
      if (length < 0.05) continue;
      const e = this.lines.next();
      e.setPosition(from);
      e.lookAt(to);
      e.setLocalScale(1, 1, length);
    }
    this.lines.finish();
  }
}

/** Cocoon sizes by animal species: half width, height and half length, m. */
const animalCocoon: Record<string, [number, number, number]> = {
  doe: [0.34, 1.25, 0.8],
  buck: [0.36, 1.35, 0.85],
  fawn: [0.24, 0.85, 0.52],
  coyote: [0.24, 0.8, 0.6],
  lion: [0.34, 1.0, 0.95],
};
/** …and by monster kind. */
const monsterCocoon: Record<string, [number, number, number]> = {
  zombie: [0.36, 1.55, 0.36],
  runner: [0.34, 1.5, 0.34],
  brute: [0.95, 2.6, 0.95],
  slime: [0.62, 0.9, 0.62],
  smallSlime: [0.42, 0.56, 0.42],
};

/** A person's cocoon: wrapped from the ankles to the shoulders, the head left out. */
export const personCocoon = (x: number, y: number, z: number, yaw: number, height = 1.75): Cocoon => ({ x, y: y + 0.05, z, yaw, width: 0.36 * (height / 1.75), height: height * 0.8, length: 0.32 * (height / 1.75) });

/** Everyone and everything in the town tied up in a web right now, and the webbed cars. */
export function townWebs(town: { traffic: Traffic; wildlife: Wildlife; monsters: Monsters; police: PoliceForce }) {
  const cocoons: Cocoon[] = [];
  const cars: WebbedCar[] = [];
  for (const p of town.traffic.people) {
    if (p.webbed > 0 && !p.doll) cocoons.push(personCocoon(p.x, p.y, p.z, p.yaw, p.child ? 1.3 : 1.72));
    const d = p.dog;
    if (d?.webbed) cocoons.push({ x: d.x, y: d.y, z: d.z, yaw: d.yaw, width: 0.2, height: 0.62, length: 0.42 });
  }
  for (const a of town.wildlife.animals) {
    if (a.state !== 'webbed') continue;
    const [width, height, length] = animalCocoon[a.species] ?? [0.3, 1, 0.7];
    cocoons.push({ x: a.x, y: a.y, z: a.z, yaw: a.yaw, width, height, length });
  }
  for (const m of town.monsters.monsters) {
    if (m.state !== 'webbed') continue;
    const [width, height, length] = monsterCocoon[m.kind] ?? [0.4, 1.5, 0.4];
    cocoons.push({ x: m.x, y: m.y, z: m.z, yaw: m.yaw, width, height, length });
  }
  for (const o of town.police.officers) if (o.webbed && !o.doll) cocoons.push(personCocoon(o.x, o.y, o.z, o.yaw));
  for (const c of town.traffic.cars) if (c.webbed > 0 && !c.burnt) cars.push({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, width: c.width, height: c.height, length: c.length });
  return { cocoons, cars };
}
