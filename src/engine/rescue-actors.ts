// Draws the rescues (specs/57-rescues.md): Ops Chief Nova in the Mission Room with a blue "?"
// while there's a rescue for your hero, the room's sliding door, the glowing map of Marin on the
// table with a light at each rescue, the Rescue Board's tiles on the wall, and a running rescue's
// people and things (sailors in the water, the capsized boat, the ambulance, the pinned).
import { type AppBase, Entity, Quat, Vec3 } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import type { HeroHQ } from '../world/hero-hq-place';
import type { Rescues, ScenePerson, SceneProp } from '../gameplay/rescue-runner';
import { heroIds } from '../gameplay/heroes';
import { rescueList } from '../gameplay/rescues';
import { heroHQMissionRoom, heroHQRules } from '../world/hero-hq-site';
import { MeshData, turn } from '../world/lowpoly';
import { pixelText } from '../world/pixel-font';
import { animalKinds, animalModel, boatModel, carModel, personModel, seaModel, type AnimalKind, type AnimalPart, type PersonLook } from '../world/models';
import { specs, type BoatSpec, type CarSpec } from '../gameplay/vehicles';
import { PersonActor } from './actors';
import { glowMaterial, meshEntity } from './meshes';

/** Ops Chief Nova in a dark blue uniform and headset (specs/57-rescues.md#nova-and-the-rescue-board). */
export const novaLook: PersonLook = { skin: 0x7a4e34, hair: 0x14100c, shirt: 0x1d2d4f, pants: 0x1a2238, shoes: 0x111111, height: 1.72, build: 0.5, hairStyle: 'ponytail', top: 'jacket', jacket: 0x22355e };

const looks: Record<ScenePerson['look'], PersonLook[]> = {
  // Sailors in orange life jackets.
  sailor: [
    { skin: 0xe0b089, hair: 0x6b3f22, shirt: 0x1f3a5f, pants: 0x2f3e55, shoes: 0xe8e8e8, height: 1.75, build: 0.5, hairStyle: 'short', top: 'jacket', jacket: 0xf0782a },
    { skin: 0x8d5a3b, hair: 0x1f1410, shirt: 0xf4f1ea, pants: 0x3a3a40, shoes: 0xe8e8e8, height: 1.66, build: 0.45, hairStyle: 'ponytail', top: 'jacket', jacket: 0xf0782a },
    { skin: 0xd9a77e, hair: 0xb9b4ac, shirt: 0x2a5a8a, pants: 0x2b2b2b, shoes: 0x3a2618, height: 1.8, build: 0.7, hairStyle: 'cap', cap: 0xf4f4f0, beard: 'stubble', top: 'jacket', jacket: 0xf0782a, senior: true },
  ],
  driver: [
    { skin: 0xc68a62, hair: 0x3a2a20, shirt: 0x5a7a4a, pants: 0x3a3a40, shoes: 0x2a2018, height: 1.74, build: 0.6, hairStyle: 'short' },
    { skin: 0xe8c3a0, hair: 0xb07a3a, shirt: 0xc94f6a, pants: 0x2f3e55, shoes: 0xe8e8e8, height: 1.66, build: 0.45, hairStyle: 'long' },
    { skin: 0x6e452c, hair: 0x15100c, shirt: 0xe8e2d4, pants: 0x4a4f55, shoes: 0x2a2018, height: 1.8, build: 0.7, hairStyle: 'buzz', beard: 'stubble' },
  ],
  // Hikers in bright shells and sun hats, with packs.
  hiker: [
    { skin: 0xe6bc9c, hair: 0x6b3f22, shirt: 0x2f8f5a, pants: 0x6b5a45, shoes: 0x5a3a24, height: 1.72, build: 0.5, hairStyle: 'sunhat', bag: 'backpack', top: 'jacket', jacket: 0xd94a2a },
    { skin: 0x8d5a3b, hair: 0x1f1410, shirt: 0xf2c230, pants: 0x3a3a40, shoes: 0x5a3a24, height: 1.64, build: 0.45, hairStyle: 'ponytail', bag: 'backpack', top: 'jacket', jacket: 0x3a7ad0 },
    { skin: 0xd9a77e, hair: 0xb9b4ac, shirt: 0x8a2f24, pants: 0x4a4f55, shoes: 0x3a2618, height: 1.78, build: 0.6, hairStyle: 'cap', cap: 0x2f5a2a, bag: 'backpack', senior: true },
    { skin: 0xc68a62, hair: 0x3a2a20, shirt: 0x6b4b8a, pants: 0x6b5a45, shoes: 0x5a3a24, height: 1.7, build: 0.5, hairStyle: 'beanie', bag: 'backpack', top: 'jacket', jacket: 0xf0782a },
  ],
  // Office workers, working late.
  office: [
    { skin: 0xe0b089, hair: 0x2a1a10, shirt: 0xf4f1ea, pants: 0x23262b, shoes: 0x111111, height: 1.76, build: 0.55, hairStyle: 'short', glasses: 'round' },
    { skin: 0x5e3b27, hair: 0x15100c, shirt: 0x7aa6d0, pants: 0x3a3a40, shoes: 0x111111, height: 1.68, build: 0.5, hairStyle: 'curly' },
    { skin: 0xd7a27a, hair: 0x7a4a26, shirt: 0xc94f6a, pants: 0x23262b, shoes: 0x3a2618, height: 1.64, build: 0.45, hairStyle: 'long' },
    { skin: 0xa8714a, hair: 0x2a1a10, shirt: 0xe8e2d4, pants: 0x4a4f55, shoes: 0x111111, height: 1.82, build: 0.65, hairStyle: 'buzz', top: 'jacket', jacket: 0x2a3a5a },
  ],
  // Park rangers and the stable hand, in tan shirts and green trousers.
  ranger: [
    { skin: 0xc68a62, hair: 0x3a2a20, shirt: 0xc9b48a, pants: 0x3f4f33, shoes: 0x3a2618, height: 1.76, build: 0.6, hairStyle: 'sunhat' },
    { skin: 0xe6bc9c, hair: 0x7a4a26, shirt: 0xc9b48a, pants: 0x3f4f33, shoes: 0x3a2618, height: 1.66, build: 0.45, hairStyle: 'ponytail' },
  ],
  // Students and a teacher at Tam High.
  student: [
    { skin: 0xa8714a, hair: 0x2a1a10, shirt: 0xd9532f, pants: 0x3b4048, shoes: 0xe8e8e8, height: 1.62, build: 0.4, hairStyle: 'ponytail', bag: 'backpack' },
    { skin: 0xe6bc9c, hair: 0x7a4a26, shirt: 0x3f8fd0, pants: 0x2f3e55, shoes: 0x2a2a2a, height: 1.7, build: 0.45, hairStyle: 'short', bag: 'backpack' },
    { skin: 0x5e3b27, hair: 0x15100c, shirt: 0xf2c230, pants: 0x3a3a40, shoes: 0xe8e8e8, height: 1.68, build: 0.45, hairStyle: 'curly', bag: 'backpack' },
    { skin: 0xd7a27a, hair: 0x5a3a24, shirt: 0x6b4b8a, pants: 0x4a4f55, shoes: 0x3a2618, height: 1.74, build: 0.6, hairStyle: 'short', glasses: 'round', top: 'jacket', jacket: 0x7a6a5a },
  ],
};

const medalColor = { gold: 0xffd23a, silver: 0xd8dde3, bronze: 0xcd7f32 } as const;
const heroLabel: Record<(typeof heroIds)[number], string> = { webshot: 'WEBSHOT', wolfclaw: 'WOLFCLAW', eyeblast: 'EYEBLAST', steelsuit: 'STEELSUIT', billionaire: 'BILLIONAIRE', hangreen: 'HANGREEN' };

/** A chunky question mark, 0.7 m tall, standing on y = 0. */
function questionModel() {
  const m = new MeshData();
  const c = 0x4fb3ff;
  m.box(0, 0.08, 0, 0.13, 0.13, 0.13, c);
  m.box(0, 0.3, 0, 0.12, 0.18, 0.12, c);
  m.box(0.12, 0.46, 0, 0.12, 0.12, 0.12, c);
  m.box(0.16, 0.6, 0, 0.12, 0.2, 0.12, c);
  m.box(0.02, 0.72, 0, 0.3, 0.12, 0.12, c);
  m.box(-0.14, 0.62, 0, 0.12, 0.12, 0.12, c);
  return m;
}

/** A white van with a red stripe and light bar: the paramedics'. */
function ambulanceModel() {
  const spec = specs.minivan as CarSpec;
  const model = carModel(spec, 0xf4f4f0);
  const m = new MeshData();
  m.append(model.body);
  for (const w of model.wheels) m.append(model.wheel, ([x, y, z]) => [x + w.position[0], y + w.position[1], z + w.position[2]]);
  m.box(0, spec.height + 0.08, 0, spec.width * 0.6, 0.16, 0.35, 0xd8302a);
  m.box(spec.width / 2 + 0.01, spec.height * 0.55, 0, 0.02, 0.18, spec.length * 0.8, 0xd8302a);
  m.box(-spec.width / 2 - 0.01, spec.height * 0.55, 0, 0.02, 0.18, spec.length * 0.8, 0xd8302a);
  return m;
}

/** A delivery truck: a cab and a tall white box with a stripe, on six wheels; 7.5 m long, facing −z. */
function truckModel() {
  const m = new MeshData();
  // The box behind, the cab in front (−z).
  m.box(0, 2.0, 1.1, 2.45, 2.7, 5.1, 0xf2f2ee);
  m.box(1.235, 1.6, 1.1, 0.02, 0.35, 5.1, 0x2f6fb8);
  m.box(-1.235, 1.6, 1.1, 0.02, 0.35, 5.1, 0x2f6fb8);
  m.box(0, 1.45, -2.45, 2.35, 1.9, 2.0, 0xd8d4c8);
  m.box(0, 1.95, -3.46, 2.0, 0.8, 0.02, 0x2a3440);
  m.box(0, 0.65, 0, 2.2, 0.35, 7.4, 0x2b2b2b);
  for (const z of [-2.6, 1.6, 2.8])
    for (const x of [-1.05, 1.05]) m.cylinder([x - 0.15, 0.5, z], [x + 0.15, 0.5, z], 0.5, 0.5, 10, 0x1d1d1d);
  return m;
}

/** A boulder `r` m in radius, sitting on y = 0. */
function boulderModel(r: number) {
  const m = new MeshData();
  m.blob(0, r * 0.8, 0, r, r * 0.85, r * 0.95, 0x8a847a, 5);
  m.blob(r * 0.35, r * 1.2, r * 0.2, r * 0.55, r * 0.45, r * 0.5, 0x9a948a, 4);
  return m;
}

/** What's left of a boulder: a scatter of stones. */
function rubbleModel(r: number) {
  const m = new MeshData();
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    m.blob(Math.cos(a) * r * 0.8, r * 0.18, Math.sin(a) * r * 0.8, r * 0.3, r * 0.2, r * 0.28, i % 2 ? 0x8a847a : 0x7a746a, 3);
  }
  return m;
}

/** A patch of fire `r` m across (radius): tongues of flame, drawn glowing. */
function fireModel(r: number) {
  const m = new MeshData();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.1,
      d = (i % 3) * r * 0.3;
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    const h = r * (0.7 + (i % 3) * 0.3);
    m.cone([x, 0, z], [x, h, z], r * 0.35, 5, i % 2 ? 0xff7a1a : 0xffc23a);
    m.cone([x, 0, z], [x, h * 0.55, z], r * 0.22, 5, 0xfff0a0);
  }
  return m;
}

/** A tower crane `height` m tall, its jib `reach` m out along −z (and a counter-jib behind), yellow lattice. */
function craneModel(height: number, reach: number) {
  const m = new MeshData();
  const yellow = 0xf2b51c;
  m.box(0, 0.4, 0, 3.2, 0.8, 3.2, 0x6f6f6f);
  // The mast: four corner posts and cross braces every 3 m.
  for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) m.box(x, height / 2, z, 0.18, height, 0.18, yellow);
  for (let y = 1.5; y < height; y += 3) {
    m.box(0, y, -0.8, 1.6, 0.1, 0.1, yellow);
    m.box(0, y, 0.8, 1.6, 0.1, 0.1, yellow);
    m.box(-0.8, y, 0, 0.1, 0.1, 1.6, yellow);
    m.box(0.8, y, 0, 0.1, 0.1, 1.6, yellow);
  }
  // The cab, the jib out over the street and the counter-jib with its weights.
  m.box(0.9, height - 1, 0, 1.2, 1.8, 1.8, 0xe8e8e8);
  m.box(0, height + 0.4, -reach / 2, 1.2, 1.2, reach + 2, yellow);
  m.box(0, height + 0.4, 6, 1.2, 1, 12, yellow);
  m.box(0, height - 0.3, 10, 2, 2, 3, 0x7a7a7a);
  m.cone([0, height + 1, 0], [0, height + 4.5, 0], 0.9, 4, yellow);
  // The snapped cable hanging from the trolley.
  m.box(0, height - 3, -reach * 0.6, 0.05, 6, 0.05, 0x1a1a1a);
  return m;
}

/** A steel I-beam 6 m long, lying along x. */
function beamModel() {
  const m = new MeshData();
  m.box(0, 0.18, 0, 6, 0.06, 0.4, 0x8a5a3a);
  m.box(0, -0.18, 0, 6, 0.06, 0.4, 0x8a5a3a);
  m.box(0, 0, 0, 6, 0.36, 0.06, 0x7a4e32);
  return m;
}

/** A red steel fire door in its frame, 1.2 m wide, hinged on its left (−x) edge, facing −z. */
function doorModel() {
  const m = new MeshData();
  m.box(0.6, 1.1, 0, 1.2, 2.2, 0.08, 0xb3261e);
  m.box(1.0, 1.05, -0.06, 0.4, 0.06, 0.06, 0xd8d8d8);
  return m;
}

/** A paraglider's wing snagged in a crown: a bright, crumpled arc. */
function wingModel() {
  const m = new MeshData();
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.22;
    m.box(Math.sin(a) * 4, Math.cos(a) * 1.4 - 1.4 + (i % 2) * 0.35, 0, 1.3, 0.25, 2.2, i % 2 ? 0xff4f8b : 0xffd23f);
  }
  return m;
}

/** A round reserve chute, white and red, its mouth down. */
function reserveModel() {
  const m = new MeshData();
  m.cone([0, -1.2, 0], [0, 0.8, 0], 3, 10, 0xf4f4f4, false);
  m.cone([0, -0.2, 0], [0, 0.85, 0], 1.6, 10, 0xd8352a, false);
  return m;
}

/** A tour yacht 14 m long, its bow toward −z: a white hull, a cabin with dark windows and a flybridge. */
function yachtModel() {
  const m = new MeshData();
  const white = 0xf4f4f0,
    navy = 0x1d2d4f,
    glass = 0x1a2430;
  m.box(0, 0.3, 1, 4.4, 1.8, 10, white);
  m.cone([0, 0.3, -4], [0, 0.3, -7.2], 2.2, 4, white);
  m.box(0, -0.45, 0, 4.5, 0.3, 12, navy);
  m.box(0, 1.25, 0.3, 4.3, 0.12, 12.4, 0xc8a878);
  m.box(0, 2.2, 1.4, 3.4, 1.8, 6, white);
  m.box(0, 2.35, -1.62, 3.2, 0.9, 0.06, glass);
  for (const k of [-1, 1]) m.box(k * 1.72, 2.35, 1.4, 0.06, 0.9, 5.4, glass);
  m.box(0, 3.25, 2, 3, 0.3, 4, white);
  m.cylinder([0, 3.4, 3], [0, 5, 3], 0.05, 0.05, 4, 0xd8d8d8);
  return m;
}

/** A fallen tree's trunk `length` m long along z, its axis at y = 0, with stubs of branches. */
function logModel(length: number) {
  const m = new MeshData();
  m.cylinder([0, 0, -length / 2], [0, 0, length / 2], 0.55, 0.45, 7, 0x5a3e28);
  for (let z = -length / 2 + 1.5; z < length / 2 - 1; z += 2.3) {
    const a = z * 2.1;
    m.cylinder([0, 0, z], [Math.cos(a) * 1.1, Math.sin(a) * 1.1, z + 0.4], 0.12, 0.06, 4, 0x4a3220);
  }
  // A clump of dark needles at one end, the crown.
  if (length > 10) m.blob(0, 0.4, length / 2 + 1, 1.6, 1.3, 1.8, 0x2f4a2a, 6);
  return m;
}

const horseKinds = animalKinds.slice(animalKinds.indexOf('chestnut')) as AnimalKind[];

/** A standing horse, its parts put together at rest, facing −z. */
function horseModel(variant: number) {
  const model = animalModel(horseKinds[variant % horseKinds.length]);
  const at = (part: AnimalPart): [number, number, number] => {
    const p = model.parts[part];
    const up = p.parent ? at(p.parent) : [0, 0, 0];
    return [up[0] + p.pivot[0], up[1] + p.pivot[1], up[2] + p.pivot[2]];
  };
  const m = new MeshData();
  for (const part of Object.keys(model.parts) as AnimalPart[]) {
    const [x, y, z] = at(part);
    m.append(model.parts[part].mesh, (q) => [q[0] + x, q[1] + y, q[2] + z]);
  }
  return m;
}

/** A soft white web cocoon round a horse's body, strands across it. */
function cocoonModel() {
  const m = new MeshData();
  m.blob(0, 1.25, 0, 0.75, 0.7, 1.35, 0xf2f2ee, 7);
  for (const z of [-0.9, -0.3, 0.3, 0.9]) m.box(0, 1.25, z, 1.62, 1.5, 0.06, 0xe0e0dc);
  return m;
}

/** A sea lion, a big seal, facing −z. */
function seaLionModel() {
  const m = new MeshData();
  m.append(seaModel('seal'), (q) => [q[0] * 1.8, q[1] * 1.8 + 0.5, q[2] * 1.8]);
  return m;
}

/** A torn net draped over a sea lion: dark green cords crossing. */
function netModel() {
  const m = new MeshData();
  const cord = 0x3a4a2a;
  for (let i = -3; i <= 3; i++) {
    m.box(i * 0.35, 0.75 + Math.cos(i * 0.4) * 0.2, 0, 0.04, 0.04, 2.6, cord);
    m.box(0, 0.75 + Math.cos(i * 0.4) * 0.2, i * 0.4, 2.2, 0.04, 0.04, cord);
  }
  m.box(0.4, 0.5, 1.2, 0.5, 0.3, 0.3, 0xe0b040);
  return m;
}

/** A tall pine marked for the firebreak with an orange band, standing on y = 0. */
function markedTreeModel() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 12, 0], 0.4, 0.18, 6, 0x5a3e28);
  m.cylinder([0, 1.5, 0], [0, 1.9, 0], 0.43, 0.42, 6, 0xff7a1a);
  for (const [y, r] of [[4, 2.6], [6.5, 2.1], [9, 1.5], [11.2, 0.9]]) m.cone([0, y, 0], [0, y + 3, 0], r, 6, 0x2f5a2f);
  return m;
}

/** A hiker's flashlight blinking: a bright glow, big enough to see from the air. */
function flashModel() {
  const m = new MeshData();
  m.blob(0, 0, 0, 2, 2, 2, 0xfff6c8, 6);
  return m;
}

/** A road flare burning red on the ground. */
function flareModel() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.25, 0], 0.04, 0.04, 5, 0x8a1a12);
  m.blob(0, 0.45, 0, 0.35, 0.45, 0.35, 0xff3a1a, 5);
  return m;
}

/** The sloop, over on its side in the water: its hull half under, the mast flat out across the water. */
function capsizedModel() {
  const model = boatModel(specs.sloop as BoatSpec);
  const m = new MeshData();
  const [place, rotate] = turn('z', (100 * Math.PI) / 180, [0, -0.4, 0]);
  m.append(model.body, place, rotate);
  return m;
}

export class RescueRenderer {
  private readonly room = heroHQMissionRoom();
  private nova: PersonActor;
  private mark: Entity;
  private doors: Entity[] = [];
  private open = 0;
  private table: Entity | null = null;
  private lights: Entity | null = null;
  private lightsKey = '';
  private board: Entity | null = null;
  private boardKey = '';
  private trophies: Entity | null = null;
  private trophiesKey = '';
  private people = new Map<string, PersonActor>();
  private props = new Map<string, Entity>();
  private time = 0;

  constructor(
    private readonly app: AppBase,
    private readonly hq: HeroHQ,
    private readonly rescues: Rescues,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.nova = new PersonActor(app, 'ops-chief-nova', personModel(novaLook));
    this.mark = meshEntity(app.graphicsDevice, 'Nova news', questionModel(), { castShadows: false, material: glowMaterial() });
    app.root.addChild(this.mark);
    // The door's two leaves, sliding apart along the wall.
    for (let i = 0; i < 2; i++) {
      const leaf = new MeshData();
      leaf.box(0, 1.4, 0, 1.1, 2.8, 0.12, 0x2a2f36);
      leaf.box(0, 1.4, -0.07, 0.06, 2.4, 0.02, 0x8fe8ff);
      const e = meshEntity(app.graphicsDevice, 'Mission Room door', leaf, { castShadows: false });
      app.root.addChild(e);
      this.doors.push(e);
    }
  }

  /** World x, z of a point in the site frame. */
  private world(p: { x: number; z: number }) {
    return { x: this.hq.x + p.x, z: this.hq.z + p.z };
  }

  /** The glowing map on the table: the land and water round the rescues, made once. */
  private buildTable() {
    const R = heroHQRules.missionRoom.table.radius - 0.08;
    const m = new MeshData();
    // The map's reach: the tower and every rescue's place, plus a margin.
    const pts = [{ x: this.hq.x, z: this.hq.z }, ...this.rescuePlaces().map((p) => p.at)];
    const cx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2,
      cz = (Math.min(...pts.map((p) => p.z)) + Math.max(...pts.map((p) => p.z))) / 2;
    const span = Math.max(...pts.map((p) => Math.hypot(p.x - cx, p.z - cz))) * 1.25 + 1500;
    const n = 40,
      cell = (2 * R) / n;
    const y = this.hq.plaza + heroHQRules.observation + 0.95;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const u = -R + (i + 0.5) * cell,
          v = -R + (j + 0.5) * cell;
        if (Math.hypot(u, v) > R) continue;
        const h = this.heightAt(cx + (u / R) * span, cz + (v / R) * span);
        const color = h <= 0.3 ? 0x123a6a : h < 60 ? 0x2a8f86 : h < 250 ? 0x4fc0b0 : 0x9fe8dc;
        m.box(u, 0, v, cell * 0.92, 0.01, cell * 0.92, color);
      }
    this.mapFrame = { cx, cz, span, R, y };
    const e = meshEntity(this.app.graphicsDevice, 'Mission Room map', m, { castShadows: false, material: glowMaterial() });
    e.setPosition(this.hq.x, y, this.hq.z);
    this.app.root.addChild(e);
    this.table = e;
  }

  private mapFrame = { cx: 0, cz: 0, span: 1, R: 1, y: 0 };

  /** Each built rescue's place in the world, with its best medal. */
  private rescuePlaces() {
    const scene = this.rescues;
    return scene.built.map((id) => ({ id, at: scene.placeOf(id), best: scene.progress.best[id]?.medal ?? null }));
  }

  /** The lights on the map: one for each rescue, its color its best medal; the running one blinks red. */
  private drawLights() {
    const running = this.rescues.running?.id ?? null;
    const blink = Math.sin(this.time * 6) > 0;
    const places = this.rescuePlaces();
    const key = places.map((p) => `${p.id}:${p.best}`).join() + `|${running}:${running && blink}`;
    if (key === this.lightsKey) return;
    this.lightsKey = key;
    this.lights?.destroy();
    const f = this.mapFrame;
    const m = new MeshData();
    const dot = (x: number, z: number, color: number, tall: number) => {
      const u = ((x - f.cx) / f.span) * f.R,
        v = ((z - f.cz) / f.span) * f.R;
      m.cylinder([u, 0, v], [u, tall, v], 0.05, 0.05, 6, color);
    };
    dot(this.hq.x, this.hq.z, 0x8fe8ff, 0.25);
    for (const p of places) {
      if (p.id === running) {
        if (blink) dot(p.at.x, p.at.z, 0xff3a2a, 0.3);
      } else dot(p.at.x, p.at.z, p.best ? medalColor[p.best] : 0xffffff, 0.15);
    }
    this.lights = meshEntity(this.app.graphicsDevice, 'Mission Room map lights', m, { castShadows: false, material: glowMaterial() });
    this.lights.setPosition(this.hq.x, f.y + 0.01, this.hq.z);
    this.app.root.addChild(this.lights);
  }

  /** The board's tiles: a column for each hero, a tile for each of his rescues in its medal's color. */
  private drawBoard() {
    const p = this.rescues.progress;
    const key = rescueList.map((r) => `${r.id}:${p.best[r.id]?.medal ?? ''}:${this.rescues.built.includes(r.id)}`).join();
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.board?.destroy();
    const m = new MeshData();
    const width = this.room.board.width;
    const col = width / heroIds.length;
    heroIds.forEach((h, i) => {
      const x = width / 2 - col * (i + 0.5);
      pixelText(m, heroLabel[h], x, 1.05, 0, 0.018, 0x8fe8ff, 0.02);
      rescueList
        .filter((r) => r.hero === h)
        .forEach((r, k) => {
          const medal = p.best[r.id]?.medal;
          const built = this.rescues.built.includes(r.id);
          const color = medal ? medalColor[medal] : built ? 0xf4f4f0 : 0x3a4048;
          m.box(x, 0.55 - k * 0.6, -0.015, col * 0.8, 0.45, 0.03, color);
        });
    });
    const b = this.room.board;
    const [place, rotate] = turn('y', Math.atan2(Math.cos(b.angle), Math.sin(b.angle)), [b.x, 0, b.z]);
    const placed = new MeshData();
    placed.append(m, place, rotate);
    this.board = meshEntity(this.app.graphicsDevice, 'Rescue Board tiles', placed, { castShadows: false, material: glowMaterial() });
    this.board.setPosition(this.hq.x, this.hq.plaza + heroHQRules.observation + 2.3, this.hq.z);
    this.app.root.addChild(this.board);
  }

  /**
   * The trophy wall (specs/57-rescues.md#rewards): a plaque with a medal for each rescue in its
   * best color under its hero's name, empty sockets for those not won, and the Vindicators star
   * over it all once every one is.
   */
  private drawTrophies() {
    const p = this.rescues.progress;
    const key = rescueList.map((r) => `${r.id}:${p.best[r.id]?.medal ?? ''}`).join();
    if (key === this.trophiesKey) return;
    this.trophiesKey = key;
    this.trophies?.destroy();
    const t = this.room.trophies;
    const m = new MeshData();
    m.box(0, 0.4, 0.02, t.width, 2.3, 0.05, 0x5a3e28);
    const col = t.width / heroIds.length;
    heroIds.forEach((h, i) => {
      const x = t.width / 2 - col * (i + 0.5);
      pixelText(m, heroLabel[h], x, 1.3, -0.01, 0.012, 0xe8d8b0, 0.02);
      rescueList
        .filter((r) => r.hero === h)
        .forEach((r, k) => {
          const medal = p.best[r.id]?.medal;
          const y = 0.85 - k * 0.55;
          if (medal) {
            // A ribbon and the medal on it.
            m.box(x, y + 0.2, -0.02, 0.12, 0.2, 0.02, 0x1d3a8a);
            m.cylinder([x, y, -0.01], [x, y, -0.05], 0.17, 0.17, 10, medalColor[medal]);
          } else m.cylinder([x, y, -0.005], [x, y, -0.015], 0.17, 0.17, 10, 0x2a2018);
        });
    });
    if (rescueList.every((r) => p.best[r.id])) {
      // The Vindicators star.
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        m.cone([0, 1.85, -0.03], [Math.sin(a) * 0.32, 1.85 + Math.cos(a) * 0.32, -0.03], 0.09, 3, 0xffd23a);
      }
    }
    const [place, rotate] = turn('y', Math.atan2(Math.cos(t.angle), Math.sin(t.angle)), [t.x, 0, t.z]);
    const placed = new MeshData();
    placed.append(m, place, rotate);
    this.trophies = meshEntity(this.app.graphicsDevice, 'Mission Room trophy wall', placed, { castShadows: false });
    this.trophies.setPosition(this.hq.x, this.hq.plaza + heroHQRules.observation + 1.3, this.hq.z);
    this.app.root.addChild(this.trophies);
  }

  update(dt: number, eye: { x: number; y: number; z: number }, game: Simulation) {
    this.time += dt;
    const near = Math.hypot(eye.x - this.hq.x, eye.z - this.hq.z) < 120 && Math.abs(eye.y - this.hq.plaza - heroHQRules.observation) < 40;
    this.nova.visible = near;
    this.mark.enabled = near && !this.rescues.running && this.rescues.hasNews(game.hero);
    for (const d of this.doors) d.enabled = near;
    if (this.table) this.table.enabled = near;
    if (this.lights) this.lights.enabled = near;
    if (this.board) this.board.enabled = near;
    if (this.trophies) this.trophies.enabled = near;
    if (near) this.drawRoom(dt, game);
    this.drawScene(dt, eye, game);
  }

  private drawRoom(dt: number, game: Simulation) {
    if (!this.table) this.buildTable();
    this.drawLights();
    this.drawBoard();
    this.drawTrophies();
    const O = this.hq.plaza + heroHQRules.observation;
    // Nova, facing the table, talking now and then.
    const n = this.world(this.room.nova);
    this.nova.apply(this.nova.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: novaLook.height, ...(Math.sin(this.time * 0.7) > 0.6 ? { gesture: 'talk' as const } : {}) }));
    this.nova.stand(n.x, O, n.z, this.room.nova.yaw);
    this.mark.setPosition(n.x, O + novaLook.height + 0.3, n.z);
    this.mark.setEulerAngles(0, this.time * 90, 0);
    // The door slides open for anyone it's open to, nearby.
    const w = game.walker;
    const d = this.world(this.room.door);
    const want = !this.hq.missionDoorShut && Math.hypot(w.x - d.x, w.z - d.z) < 4 && Math.abs(w.y - O) < 2 ? 1 : 0;
    this.open += Math.sign(want - this.open) * Math.min(Math.abs(want - this.open), dt * 2.5);
    const a = this.room.door.angle;
    const tx = -Math.sin(a),
      tz = Math.cos(a);
    const yaw = (Math.atan2(-Math.cos(a), -Math.sin(a)) * 180) / Math.PI;
    this.doors.forEach((e, i) => {
      const side = i ? 1 : -1;
      const along = side * (0.55 + this.open * 1.15);
      e.setPosition(d.x + tx * along, O, d.z + tz * along);
      e.setEulerAngles(0, yaw, 0);
    });
  }

  /** A running (or just finished) rescue's people and things, within sight. */
  private drawScene(dt: number, eye: { x: number; z: number }, game: Simulation) {
    const scene = this.rescues.scene;
    const show = scene !== null && Math.hypot(eye.x - scene.center.x, eye.z - scene.center.z) < 900;
    const people = show ? scene!.people(game) : [];
    const keep = new Set(people.map((p) => p.key));
    for (const [k, a] of this.people)
      if (!keep.has(k)) {
        a.visible = false;
      }
    for (const [i, p] of people.entries()) {
      let a = this.people.get(p.key);
      const list = looks[p.look];
      const look = list[i % list.length];
      if (!a) {
        a = new PersonActor(this.app, `rescue-${p.key}`, personModel(look));
        this.people.set(p.key, a);
      }
      a.visible = true;
      this.pose(a, p, look, dt, game);
    }
    const props = show ? scene!.props() : [];
    const want = new Set(props.map((p) => `${p.key}:${p.kind}`));
    for (const [k, e] of this.props) e.enabled = want.has(k);
    for (const p of props) this.prop(p, game);
  }

  private pose(a: PersonActor, p: ScenePerson, look: PersonLook, dt: number, game: Simulation) {
    if (p.pose === 'lying' || p.pose === 'knocked') {
      a.apply(a.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: look.height, tumble: { mode: 'flop', energy: p.pose === 'lying' ? 0.15 : 0, seed: 3 } }));
      a.tumble(new Vec3(p.x, p.y + 0.15, p.z), new Quat().setFromEulerAngles(-90, (p.yaw * 180) / Math.PI, 0));
      return;
    }
    if (p.pose === 'carried') {
      // Across Steelsuit's arms, in front of his chest.
      const w = game.walker;
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      a.apply(a.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: look.height, tumble: { mode: 'flop', energy: 0, seed: 5 } }));
      a.tumble(new Vec3(w.x + fx * 0.55, w.y + 1.15, w.z + fz * 0.55), new Quat().setFromEulerAngles(-90, ((w.yaw + Math.PI / 2) * 180) / Math.PI, 0));
      return;
    }
    const swimming = p.pose === 'swim';
    a.apply(a.animator.update(dt, { forward: p.speed ?? 0, side: 0, airborne: false, vy: 0, swimming, height: look.height, yaw: p.yaw, ...(p.wave || p.sliding ? { gesture: 'wave' as const } : {}) }));
    a.stand(p.x, p.y, p.z, p.yaw);
  }

  private prop(p: SceneProp, game: Simulation) {
    // A prop that changed what it is (a boulder burst to rubble) is made again.
    const key = `${p.key}:${p.kind}`;
    let e = this.props.get(key);
    if (!e) {
      e = this.makeProp(p);
      this.app.root.addChild(e);
      this.props.set(key, e);
    }
    e.enabled = true;
    if (p.kind === 'line') {
      // A unit line along −z, stretched from (x, y, z) to its far end.
      const to = p.to ?? p;
      const len = Math.max(0.01, Math.hypot(to.x - p.x, to.y - p.y, to.z - p.z));
      e.setPosition(p.x, p.y, p.z);
      // Straight up or down, the usual up is along it: turn about x instead.
      if (Math.abs(to.y - p.y) > len * 0.9) e.lookAt(to.x, to.y, to.z, 1, 0, 0);
      else e.lookAt(to.x, to.y, to.z);
      e.setLocalScale(1, 1, len);
      return;
    }
    // Scenes set y for things off the ground (a fire on a roof, a rolling boulder); 0 means on the ground.
    const bob = Math.sin(this.time * 1.3 + p.x) * 0.08;
    const y = p.kind === 'capsized' ? game.world.waterLevel + bob : p.kind === 'yacht' ? p.y + bob : p.y || this.heightAt(p.x, p.z);
    e.setPosition(p.x, y, p.z);
    const yaw = (p.yaw * 180) / Math.PI;
    if (p.kind === 'log') {
      // Lying with its axis a trunk's radius up, tumbling about it as it flies.
      e.setPosition(p.x, y + 0.55, p.z);
      e.setRotation(new Quat().setFromEulerAngles(0, yaw, 0).mul(new Quat().setFromEulerAngles(0, 0, ((p.roll ?? 0) * 180) / Math.PI)));
    } else if (p.kind === 'tree') {
      // Falling away from the inn: tipped forward (−z) about its foot.
      e.setRotation(new Quat().setFromEulerAngles(0, yaw, 0).mul(new Quat().setFromEulerAngles(-88 * (p.size ?? 0), 0, 0)));
    } else if (p.kind === 'flash') {
      e.setLocalScale(1, 1, 1);
    } else if (p.kind === 'flare') {
      const f = 1 + Math.sin(this.time * 23 + p.x) * 0.2;
      e.setLocalScale(f, f, f);
    } else if (p.kind === 'fire') {
      // Flickering.
      const f = 1 + Math.sin(this.time * 11 + p.x) * 0.12 + Math.sin(this.time * 17 + p.z) * 0.08;
      e.setLocalScale(1, f, 1);
      e.setEulerAngles(0, (this.time * 40) % 360, 0);
    } else if (p.kind === 'door') {
      // Torn open: swung out flat against the wall.
      e.setEulerAngles(0, (p.yaw * 180) / Math.PI + (p.size === 0 ? 100 : 0), 0);
    } else e.setEulerAngles(0, (p.yaw * 180) / Math.PI, 0);
  }

  private makeProp(p: SceneProp): Entity {
    const device = this.app.graphicsDevice;
    const size = p.size ?? 1;
    switch (p.kind) {
      case 'ambulance':
        return meshEntity(device, 'Rescue ambulance', ambulanceModel());
      case 'capsized':
        return meshEntity(device, 'Rescue capsized boat', capsizedModel());
      case 'truck':
        return meshEntity(device, 'Rescue truck', truckModel());
      case 'boulder':
        return meshEntity(device, 'Rescue boulder', boulderModel(size));
      case 'rubble':
        return meshEntity(device, 'Rescue rubble', rubbleModel(size), { castShadows: false });
      case 'fire':
        return meshEntity(device, 'Rescue fire', fireModel(size), { castShadows: false, material: glowMaterial() });
      case 'line': {
        // A taut line 1 m long along −z, stretched to fit each frame.
        const m = new MeshData();
        m.cylinder([0, 0, 0], [0, 0, -1], 0.03, 0.03, 4, 0xe8e8e8);
        return meshEntity(device, 'Rescue line', m, { castShadows: false });
      }
      case 'crane': {
        const to = p.to ?? p;
        return meshEntity(device, 'Rescue crane', craneModel(size, Math.hypot(to.x - p.x, to.z - p.z)));
      }
      case 'beam':
        return meshEntity(device, 'Rescue beam', beamModel());
      case 'door':
        return meshEntity(device, 'Rescue fire door', doorModel());
      case 'glider':
        return meshEntity(device, 'Rescue glider wing', wingModel(), { castShadows: false });
      case 'reserve':
        return meshEntity(device, 'Rescue reserve chute', reserveModel(), { castShadows: false });
      case 'yacht':
        return meshEntity(device, 'Rescue yacht', yachtModel());
      case 'log':
        return meshEntity(device, 'Rescue fallen tree', logModel(size));
      case 'horse':
        return meshEntity(device, 'Rescue horse', horseModel(size));
      case 'cocoon':
        return meshEntity(device, 'Rescue cocoon', cocoonModel());
      case 'sealion':
        return meshEntity(device, 'Rescue sea lion', seaLionModel());
      case 'net':
        return meshEntity(device, 'Rescue net', netModel(), { castShadows: false });
      case 'tree':
        return meshEntity(device, 'Rescue marked tree', markedTreeModel());
      case 'flash':
        return meshEntity(device, 'Rescue flashlight', flashModel(), { castShadows: false, material: glowMaterial() });
      case 'flare':
        return meshEntity(device, 'Rescue flare', flareModel(), { castShadows: false, material: glowMaterial() });
      default:
        return meshEntity(device, `Rescue ${p.kind}`, boulderModel(size));
    }
  }
}
