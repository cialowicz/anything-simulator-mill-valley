// Mesozoic Mountain's lamps (specs/45-mesozoic-mountain.md#lights): a bulb and a soft halo at
// each, lit or dark by circuit, so the whole park goes dark at once when the power fails. Their
// posts are drawn with the rest of the park (world-render.ts). Lamps are gathered into a few
// meshes a circuit, square by square, so they cost little and can be switched together.
import { type AppBase, Entity } from 'playcanvas';
import { lampZones, type Lamp, type LampZone } from '../world/park-tour';
import { MeshData } from '../world/lowpoly';
import { lightPool } from '../world/building-mesh';
import type { MesozoicPark } from '../world/mesozoic';
import { glowMaterial, haloMaterial, meshEntity, poolMaterial } from './meshes';

const cell = 300;
const looks: Record<LampZone, { bulb: number; size: number; halo: number; glow: number; pool?: { radius: number; color: number } }> = {
  road: { bulb: 0xfff0b8, size: 0.32, halo: 0xd8932c, glow: 0.62, pool: { radius: 10, color: 0xa88248 } },
  exhibit: { bulb: 0xfff6dc, size: 0.24, halo: 0x9a8a60, glow: 0.4, pool: { radius: 7, color: 0x948462 } },
  fence: { bulb: 0xffa028, size: 0.18, halo: 0xb04c10, glow: 0.3 },
};
/** A floodlight's pool beyond each paddock's sign, this far in and this wide, m. */
const flood = { in: 14, radius: 14, color: 0xa09070 };

export class ParkLights {
  private readonly lit = new Map<LampZone, Entity[]>();
  private readonly dark = new Map<LampZone, Entity[]>();
  /** A blinking red lamp showing where to go while the power is out. */
  private readonly beacon: Entity;
  /** A flare burning on the ground. */
  private readonly flareLight: Entity;
  private shown: Partial<Record<LampZone, boolean>> = {};

  constructor(app: AppBase, lamps: Lamp[], park: MesozoicPark, ground: (x: number, z: number) => number) {
    const device = app.graphicsDevice;
    for (const zone of lampZones) {
      const look = looks[zone];
      const cells = new Map<string, Lamp[]>();
      for (const l of lamps.filter((l) => l.zone === zone)) {
        const key = `${Math.floor(l.x / cell)},${Math.floor(l.z / cell)}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(l);
      }
      const lit: Entity[] = [],
        dark: Entity[] = [];
      for (const group of cells.values()) {
        const o = { x: group[0].x, y: group[0].y, z: group[0].z };
        const on = new MeshData(),
          off = new MeshData(),
          halo = new MeshData();
        for (const l of group) {
          const [x, y, z] = [l.x - o.x, l.y - o.y, l.z - o.z];
          const s = look.size;
          on.box(x, y, z, s, s * 1.1, s, look.bulb);
          off.box(x, y, z, s, s * 1.1, s, 0x35383a);
          halo.blob(x, y, z, look.glow, look.glow, look.glow, look.halo, 8);
        }
        const place = (e: Entity) => {
          e.setPosition(o.x, o.y, o.z);
          app.root.addChild(e);
          return e;
        };
        const quiet = { castShadows: false, receiveShadows: false };
        lit.push(place(meshEntity(device, 'Park lamps', on, { ...quiet, material: glowMaterial() })));
        lit.push(place(meshEntity(device, 'Park lamp glow', halo, { ...quiet, material: haloMaterial() })));
        dark.push(place(meshEntity(device, 'Park lamps out', off, quiet)));
      }
      // At night, pools of light on the ground; the exhibits' floodlights reach into their pens.
      const pools = new Map<string, { x: number; z: number; radius: number; color: number }[]>();
      const pool = (x: number, z: number, radius: number, color: number) => {
        const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
        (pools.get(key) ?? pools.set(key, []).get(key)!).push({ x, z, radius, color });
      };
      if (look.pool) for (const l of lamps.filter((l) => l.zone === zone)) pool(l.x, l.z, look.pool.radius, look.pool.color);
      if (zone === 'exhibit')
        for (const e of park.exhibits ?? []) {
          const pen = e.paddock === null ? null : park.paddocks[e.paddock];
          if (!pen) continue;
          const d = Math.hypot(pen.x - e.x, pen.z - e.z) || 1;
          pool(e.x + ((pen.x - e.x) / d) * flood.in, e.z + ((pen.z - e.z) / d) * flood.in, flood.radius, flood.color);
        }
      for (const group of pools.values()) {
        const o = { x: group[0].x, y: ground(group[0].x, group[0].z), z: group[0].z };
        const mesh = new MeshData();
        for (const p of group) lightPool(mesh, p.x - o.x, 0, p.z - o.z, p.radius, p.color, (x, z) => ground(x + o.x, z + o.z) - o.y);
        const e = meshEntity(device, 'Park lamp pools', mesh, { castShadows: false, receiveShadows: false, material: poolMaterial() });
        e.setPosition(o.x, o.y, o.z);
        app.root.addChild(e);
        lit.push(e);
      }
      this.lit.set(zone, lit);
      this.dark.set(zone, dark);
      this.set(zone, true);
    }
    const red = new MeshData().box(0, 0, 0, 0.18, 0.18, 0.18, 0xff2a1a);
    const glow = new MeshData().blob(0, 0, 0, 0.9, 0.9, 0.9, 0xb0180c, 4);
    this.beacon = new Entity('Emergency lamp');
    this.beacon.addChild(meshEntity(device, 'Lamp', red, { castShadows: false, material: glowMaterial() }));
    this.beacon.addChild(meshEntity(device, 'Glow', glow, { castShadows: false, material: haloMaterial() }));
    this.beacon.enabled = false;
    app.root.addChild(this.beacon);
    this.flareLight = new Entity('Flare');
    this.flareLight.addChild(meshEntity(device, 'Flame', new MeshData().box(0, 0.1, 0, 0.12, 0.3, 0.12, 0xff4020), { castShadows: false, material: glowMaterial() }));
    this.flareLight.addChild(meshEntity(device, 'Glow', new MeshData().blob(0, 0.3, 0, 2.2, 1.6, 2.2, 0xc02010, 6), { castShadows: false, material: haloMaterial() }));
    this.flareLight.enabled = false;
    app.root.addChild(this.flareLight);
  }

  /** A flare burning at `at`, flickering with `time`, or none. */
  flare(at: { x: number; y: number; z: number } | null, time: number) {
    this.flareLight.enabled = at !== null;
    if (!at) return;
    this.flareLight.setPosition(at.x, at.y, at.z);
    const f = 0.85 + 0.15 * Math.sin(time * 23) * Math.sin(time * 7.3);
    this.flareLight.setLocalScale(f, f, f);
  }

  /** Lights or darkens a circuit. */
  set(zone: LampZone, on: boolean) {
    if (this.shown[zone] === on) return;
    this.shown[zone] = on;
    for (const e of this.lit.get(zone)!) e.enabled = on;
    for (const e of this.dark.get(zone)!) e.enabled = !on;
  }

  /** The red lamp over `at`, blinking with `time`, or none. */
  mark(at: { x: number; y: number; z: number } | null, time: number) {
    this.beacon.enabled = at !== null && time % 1 < 0.6;
    if (at) this.beacon.setPosition(at.x, at.y, at.z);
  }

  /** For checks: which circuits are lit. */
  get on() {
    return lampZones.filter((z) => this.shown[z]);
  }
}
