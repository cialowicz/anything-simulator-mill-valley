// Draws Danger Close and Burnover (specs/63-fire-season.md): the hotshot crew, painted red once
// they're hit, each under a marker that shows whether they're clear of the line; the orange panels
// along what's still to drop; its orange and blue smoke; their silver fire shelters; and the ring where retardant would land.
import { type AppBase, type Entity, Quat, type StandardMaterial, Vec3 } from 'playcanvas';
import { crewNames, type DangerClose, type DropScene } from '../gameplay/danger-close';
import { V3 } from '../physics/math';
import { MeshData } from '../world/lowpoly';
import { personModel, type PersonLook } from '../world/models';
import { giverLooks } from './activity-actors';
import { PersonActor, PuffCloud, Smoke, canopyMesh } from './actors';
import { cloudFogPS } from './fog-layer';
import { plumeSoftPS, soften } from './soft';
import { glowMaterial, lowPolyMaterial, meshEntity, seenThroughMaterial, toMesh } from './meshes';

/** How far off the crew, and the rest, is drawn, m; the ring's blocks; how the markers grow with distance; and the smoke's columns. */
const look = { crew: 1500, reach: 6000, ring: 28, marker: { least: 0.5, far: 130, most: 5 }, smoke: { scale: 18, spread: 4 }, hand: { scale: 5, spread: 1 }, lamp: { z: 5.9, up: 3.2 } };

const skins = [0xd2a07c, 0x8d5a3b, 0xe0b089, 0x6b4630, 0xc48a66, 0xe8c2a0, 0xa8714a, 0xb98360];
const hairs: PersonLook['hairStyle'][] = ['cap', 'cap', 'cap', 'cap', 'cap', 'cap', 'cap', 'cap'];
const paint = 0xb8302c;

/** A hotshot: yellow shirt, green trousers, a yellow helmet (Teo's is red) and a pack; or all of it red with retardant. */
function hotshot(i: number, painted: boolean): PersonLook {
  const c = (color: number) => (painted ? paint : color);
  return { skin: c(skins[i]), hair: c(0x2a1c14), shirt: c(0xe8c43a), pants: c(0x4a5638), shoes: c(0x2a2018), height: 1.66 + ((i * 7) % 5) * 0.035, build: 0.5 + (i % 3) * 0.1, hairStyle: hairs[i], cap: c(i === 0 ? 0xb8261e : 0xf0c020), top: 'long', bag: 'backpack' };
}

/** A diamond standing on its point, 1 m tall. */
function diamond(color: number) {
  const m = new MeshData();
  m.blob(0, 0.5, 0, 0.32, 0.5, 0.32, color, 4);
  return m;
}

function block(w: number, h: number, d: number, color: number) {
  const m = new MeshData();
  m.box(0, h / 2, 0, w, h, d, color);
  return m;
}

/** A fire shelter over someone lying down: a low silver tent, its long way along z. */
function shelter() {
  const m = new MeshData();
  m.blob(0, 0.1, 0, 0.62, 0.5, 1.15, 0xc9cfd6, 5);
  return m;
}

/** A drip torch hanging from its handle at the origin: a red can, with a spout out ahead and a flame at its wick. */
function dripTorch() {
  const m = new MeshData();
  m.cylinder([0, -0.34, 0], [0, -0.06, 0], 0.075, 0.075, 8, 0xc43a2a);
  m.cylinder([0, -0.06, 0], [0, -0.03, 0], 0.05, 0.03, 8, 0x8f979e);
  m.box(0, 0.0, 0.0, 0.025, 0.02, 0.14, 0x3a3d40);
  m.cylinder([0, -0.05, -0.02], [0, 0.04, -0.2], 0.014, 0.012, 6, 0x8f979e);
  m.cylinder([0, 0.04, -0.2], [0, 0.02, -0.32], 0.012, 0.016, 6, 0x8f979e);
  m.blob(0, 0.04, -0.36, 0.035, 0.06, 0.035, 0xffa030, 5);
  return m;
}

const distantKinds: ReadonlySet<string> = new Set(['gray', 'white']);

function farMaterial() {
  const m = lowPolyMaterial().clone();
  m.getShaderChunks('glsl').set('fogPS', cloudFogPS);
  m.setParameter('uFogReach', 1);
  return soften(m as StandardMaterial, plumeSoftPS);
}

/** Where a place in the airplane's hold is now, and how she's heading; null without her. */
type HoldPoint = (x: number, z: number) => { x: number; y: number; z: number; yaw: number } | null;

type Aim = ReturnType<DangerClose['aimAt']>;
const ringColors: Record<Aim, number> = { line: 0x4dff6a, crew: 0xff3b30, off: 0xffffff };

export class DangerRenderer {
  private crew: { plain: PersonActor; red: PersonActor | null; clear: Entity; hold: Entity; shelter: Entity; canopy: Entity | null }[] = [];
  private panels: Entity[] = [];
  /** The drop's ring in each color, the blocks of each made when first needed. */
  private ring: Partial<Record<Aim, Entity[]>> = {};
  /** The marker smoke's columns. */
  private smoke: Smoke[] = [];
  /** What's thrown by hand, sized to be seen from the ground. */
  private hand: Smoke | null = null;
  private cloud: PuffCloud | null = null;
  /** Smokes miles off, hazed as the fires' columns are (specs/63-fire-season.md#first-smoke). */
  private distant: { cloud: PuffCloud; material: StandardMaterial; columns: Smoke[] } | null = null;
  private drip: { can: Entity; drops: Entity[]; poured: number } | null = null;
  /** In the airplane's hold: Jo, and the jump light over the ramp, red and green. */
  private mate: PersonActor | null = null;
  private lamps: Record<'red' | 'green', Entity> | null = null;
  private time = 0;

  constructor(
    private readonly app: AppBase,
    private readonly ground: (x: number, z: number) => number,
  ) {}

  private add(name: string, m: MeshData, material = glowMaterial()) {
    const mesh = toMesh(this.app.graphicsDevice, m);
    const e = meshEntity(this.app.graphicsDevice, name, mesh, { castShadows: false, material });
    this.app.root.addChild(e);
    return e;
  }

  /** The ring on the ground where retardant let go now would land: green on the line, red on the crew, else white. */
  aim(at: { x: number; y: number; z: number; radius: number } | null, on: Aim = 'off') {
    for (const [k, ring] of Object.entries(this.ring)) if (!at || k !== on) for (const e of ring) e.enabled = false;
    if (!at) return;
    const blocks = (this.ring[on] ??= Array.from({ length: look.ring }, () => this.add('Drop ring', block(1.8, 0.5, 2.2, ringColors[on]), seenThroughMaterial())));
    blocks.forEach((e, i) => {
      e.enabled = true;
      const a = (i / look.ring) * Math.PI * 2;
      const x = at.x + Math.cos(a) * at.radius,
        z = at.z + Math.sin(a) * at.radius;
      e.setPosition(x, this.ground(x, z) + 0.2, z);
      const size = Math.min(1, at.radius / 12);
      e.setLocalScale(size, size, size);
      e.setEulerAngles(0, (-a * 180) / Math.PI, 0);
    });
  }

  /** `slant`: how the wind leans the marker smoke (see `smokeSlant`). */
  update(dt: number, camera: { x: number; z: number }, scene: DropScene | null, slant: { x: number; z: number }, haze: (distance: number) => number = () => 1, hold: HoldPoint = () => null) {
    this.time += dt;
    const near = scene && Math.hypot(scene.center.x - camera.x, scene.center.z - camera.z) < look.reach ? scene : null;
    this.drawCrew(dt, camera, near, hold);
    this.drawHold(dt, near, hold);
    this.drawLine(dt, near, slant);
    this.drawDistant(dt, camera, near, slant, haze);
  }

  private drawDistant(dt: number, camera: { x: number; z: number }, scene: DropScene | null, slant: { x: number; z: number }, haze: (distance: number) => number) {
    const far = scene?.smoke.filter((c) => distantKinds.has(c.kind)) ?? [];
    if (far.length && !this.distant) {
      const material = farMaterial();
      this.distant = { cloud: new PuffCloud(this.app, material), material, columns: [] };
    }
    const d = this.distant;
    if (!d) return;
    d.cloud.clear();
    while (d.columns.length < far.length) d.columns.push(new Smoke(this.app, { ...look.smoke, cloud: d.cloud }));
    const still = new V3(0, 0, 0);
    d.columns.forEach((column, k) => {
      // By its place, so one crossed off doesn't move another's puffs.
      const c = far[k];
      if (c) column.update(dt, c.kind, new V3(c.x, this.ground(c.x, c.z) + 0.3, c.z), still, slant);
      else column.update(dt, null, still, still);
    });
    if (far.length) d.material.setParameter('uFogReach', haze(Math.max(...far.map((c) => Math.hypot(c.x - camera.x, c.z - camera.z)))));
    d.cloud.flush();
  }

  private drawHold(dt: number, scene: DropScene | null, hold: HoldPoint) {
    const h = scene?.hold;
    const at = h && hold(h.mate.x, h.mate.z);
    const over = h && hold(0, look.lamp.z);
    if (this.mate) this.mate.visible = !!at;
    if (this.lamps) for (const [k, e] of Object.entries(this.lamps)) e.enabled = !!over && h?.lamp === k;
    if (!h || !at || !over) return;
    this.mate ??= new PersonActor(this.app, 'loadmaster', personModel(giverLooks.jo), 9);
    this.mate.visible = true;
    const yaw = at.yaw + h.mate.yaw;
    this.mate.apply(this.mate.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.78, yaw, gesture: h.mate.wave ? 'wave' : 'talk' }));
    this.mate.stand(at.x, at.y, at.z, yaw);
    this.lamps ??= { red: this.add('Jump light', block(0.55, 0.16, 0.12, 0xff2a1a)), green: this.add('Jump light', block(0.55, 0.16, 0.12, 0x2dff5a)) };
    const lamp = this.lamps[h.lamp];
    lamp.enabled = true;
    lamp.setPosition(over.x, over.y + look.lamp.up, over.z);
    lamp.setEulerAngles(0, (over.yaw * 180) / Math.PI, 0);
  }

  private drawCrew(dt: number, camera: { x: number; z: number }, scene: DropScene | null, hold: HoldPoint) {
    if (scene && !this.crew.length)
      this.crew = crewNames.map((name, i) => ({
        plain: new PersonActor(this.app, `hotshot-${name}`, personModel(hotshot(i, false)), i),
        red: null,
        clear: this.add('Crew clear', diamond(0x58e07a)),
        hold: this.add('Crew on the line', diamond(0xff4a3a)),
        shelter: this.add('Fire shelter', shelter(), lowPolyMaterial()),
        canopy: null,
      }));
    this.crew.forEach((a, i) => {
      const m = scene?.crew[i];
      // In the airplane, wherever she's got to; gone if she has.
      const in122 = m?.aboard ? hold(m.aboard.x, m.aboard.z) : null;
      const c = m?.aboard ? in122 && { ...m, x: in122.x, z: in122.z, y: in122.y, yaw: in122.yaw + m.aboard.yaw } : m;
      const d = c ? Math.hypot(c.x - camera.x, c.z - camera.z) : Infinity;
      const seen = d < look.crew;
      const up = c?.state === 'falling' || c?.state === 'canopy';
      if (a.canopy) a.canopy.enabled = c?.state === 'canopy';
      if (c && up) return this.drawJumper(dt, a, c, d, i);
      if (c?.painted && seen) a.red ??= new PersonActor(this.app, `hotshot-red-${c.name}`, personModel(hotshot(i, true)), i);
      const person = c?.painted && a.red ? a.red : a.plain;
      const under = !!scene?.shelter;
      for (const p of [a.plain, a.red]) if (p) p.visible = seen && p === person && !under;
      a.shelter.enabled = !!c && under;
      const safe = !!c && !!scene && scene.clear(c);
      const marked = !!c && !scene?.unmarked;
      a.clear.enabled = marked && safe;
      a.hold.enabled = marked && !safe;
      if (!c) return;
      const y = in122 ? in122.y : this.ground(c.x, c.z);
      // Bigger the farther off you are, so they show from the cockpit.
      const size = Math.min(look.marker.most, Math.max(look.marker.least, d / look.marker.far));
      const mark = safe ? a.clear : a.hold;
      mark.setPosition(c.x, y + 2.3 + size * 0.3, c.z);
      mark.setEulerAngles(0, this.time * 90, 0);
      mark.setLocalScale(size, size, size);
      if (under) {
        a.shelter.setPosition(c.x, y, c.z);
        a.shelter.setEulerAngles(0, i * 47, 0);
        return;
      }
      if (!seen) return;
      const height = 1.7;
      const still = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height };
      if (c.down > 0) {
        person.apply(person.animator.update(dt, { ...still, tumble: { mode: 'flop', energy: 0, seed: i } }));
        person.tumble(new Vec3(c.x, y + 0.15, c.z), new Quat().setFromEulerAngles(-90, i * 47, 0));
        return;
      }
      // Teo waves you in once the line's clear.
      const wave = i === 0 && !!scene?.wave && c.speed === 0;
      const gesture = scene?.cheer && c.speed === 0 ? ('cheer' as const) : wave ? ('wave' as const) : null;
      person.apply(person.animator.update(dt, { ...still, forward: c.speed, yaw: c.yaw, ...(gesture ? { gesture } : {}) }));
      person.stand(c.x, y, c.z, c.yaw);
    });
  }

  /** The drip torch in your hand (specs/63-fire-season.md#backburn), and the burning drops it pours while it's on. */
  torch(dt: number, hand: V3 | null, yaw: number, on: boolean) {
    if (!hand) {
      if (this.drip) for (const e of [this.drip.can, ...this.drip.drops]) e.enabled = false;
      return;
    }
    this.drip ??= { can: this.add('Drip torch', dripTorch(), lowPolyMaterial()), drops: Array.from({ length: 6 }, () => this.add('Burning drop', block(0.06, 0.09, 0.06, 0xffa030))), poured: 0 };
    const { can, drops } = this.drip;
    this.drip.poured += dt;
    const degrees = (yaw * 180) / Math.PI;
    can.enabled = true;
    can.setPosition(hand.x, hand.y - 0.02, hand.z);
    can.setEulerAngles(on ? -48 : 0, degrees, 0);
    // From the spout: ahead of the hand, and down to the ground.
    const x = hand.x - Math.sin(yaw) * 0.42,
      z = hand.z - Math.cos(yaw) * 0.42;
    const floor = this.ground(x, z);
    drops.forEach((e, i) => {
      e.enabled = on;
      if (!on) return;
      const t = (this.drip!.poured * 1.8 + i / drops.length) % 1;
      e.setPosition(x + Math.sin(i * 2.4) * 0.05 * t, hand.y - 0.1 - (hand.y - 0.1 - floor) * t * t, z + Math.cos(i * 2.4) * 0.05 * t);
    });
  }

  /** One of them coming down (specs/63-fire-season.md#smokejumpers): spread out falling free, then hanging under a canopy. */
  private drawJumper(dt: number, a: DangerRenderer['crew'][number], c: NonNullable<DropScene['crew'][number]>, d: number, i: number) {
    for (const e of [a.clear, a.hold, a.shelter]) e.enabled = false;
    if (a.red) a.red.visible = false;
    const seen = d < look.crew;
    a.plain.visible = seen;
    const y = c.y!;
    const yaw = (c.yaw * 180) / Math.PI;
    if (c.state === 'canopy') {
      if (!a.canopy) {
        a.canopy = meshEntity(this.app.graphicsDevice, 'Smokejumper canopy', canopyMesh(this.app.graphicsDevice), { castShadows: false });
        this.app.root.addChild(a.canopy);
      }
      a.canopy.setPosition(c.x, y + 1.3, c.z);
      a.canopy.setEulerAngles(0, yaw, Math.sin(this.time * 0.8 + i * 1.7) * 6);
    }
    if (!seen) return;
    a.plain.apply(a.plain.animator.update(dt, { forward: 0, side: 0, airborne: true, vy: 0, swimming: false, height: 1.7, yaw: c.yaw }));
    const turn = new Quat().setFromEulerAngles(0, yaw, 0);
    a.plain.tumble(new Vec3(c.x, y + 0.95, c.z), c.state === 'falling' ? turn.mul(new Quat().setFromEulerAngles(-80, 0, 0)) : turn);
  }

  private drawLine(dt: number, scene: DropScene | null, slant: { x: number; z: number }) {
    const panels = scene?.panels ?? [];
    while (this.panels.length < panels.length) this.panels.push(this.add('Line panel', block(5, 0.25, 11, 0xff8a1e), seenThroughMaterial()));
    this.panels.forEach((e, k) => {
      const p = panels[k];
      e.enabled = !!p;
      if (!p) return;
      const { dir } = p;
      const ahead = this.ground(p.x + dir.x * 3, p.z + dir.z * 3),
        behind = this.ground(p.x - dir.x * 3, p.z - dir.z * 3);
      e.setPosition(p.x, this.ground(p.x, p.z) + (scene?.small ? 0.05 : 0.25), p.z);
      e.setLocalScale(scene?.small ? 0.3 : 1, 1, scene?.small ? 0.55 : 1);
      e.setEulerAngles((Math.atan2(ahead - behind, 6) * 180) / Math.PI, (Math.atan2(-dir.x, -dir.z) * 180) / Math.PI, 0);
    });
    if (scene) this.cloud ??= new PuffCloud(this.app);
    const cloud = this.cloud;
    if (!cloud) return;
    cloud.clear();
    const columns = scene?.small ? [] : (scene?.smoke ?? []).filter((c) => !distantKinds.has(c.kind));
    const thrown = scene?.small ? scene.smoke[0] : undefined;
    while (this.smoke.length < columns.length) this.smoke.push(new Smoke(this.app, { ...look.smoke, cloud }));
    const still = new V3(0, 0, 0);
    this.smoke.forEach((column, k) => {
      const c = columns[k];
      if (c) column.update(dt, c.kind, new V3(c.x, this.ground(c.x, c.z) + 0.3, c.z), still, slant);
      else column.update(dt, null, still, still);
    });
    if (thrown) this.hand ??= new Smoke(this.app, { ...look.hand, cloud });
    if (thrown) this.hand!.update(dt, thrown.kind, new V3(thrown.x, this.ground(thrown.x, thrown.z) + 0.2, thrown.z), still, slant);
    else this.hand?.update(dt, null, still, still);
    cloud.flush();
  }

  /** What's drawn, for checking in the browser. */
  get drawn() {
    return { hold: this.lamps?.green.enabled ? 'green' : this.lamps?.red.enabled ? 'red' : null, crew: this.crew.filter((a) => a.plain.root.enabled || a.red?.root.enabled).length, panels: this.panels.filter((e) => e.enabled).length, torch: !!this.drip?.can.enabled, canopies: this.crew.filter((a) => a.canopy?.enabled).length, shelters: this.crew.filter((a) => a.shelter.enabled).length, ring: (Object.keys(this.ring) as Aim[]).find((k) => this.ring[k]![0].enabled) ?? null };
  }
}
