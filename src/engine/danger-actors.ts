// Draws Danger Close (specs/63-fire-season.md#danger-close): the hotshot crew, painted red once
// they're hit, each under a marker that shows whether they're clear of the line; the orange panels
// along the stretch to drop; its orange and blue smoke; and the ring where retardant would land.
import { type AppBase, type Entity, Quat, Vec3 } from 'playcanvas';
import { checkPoints, crewNames, dangerCloseRules, offLine, type DangerClose } from '../gameplay/danger-close';
import { V3 } from '../physics/math';
import { MeshData } from '../world/lowpoly';
import { personModel, type PersonLook } from '../world/models';
import { PersonActor, PuffCloud, Smoke } from './actors';
import { glowMaterial, meshEntity, seenThroughMaterial, toMesh } from './meshes';

/** How far off the crew, and the rest, is drawn, m; the ring's blocks; how the markers grow with distance; the smoke's columns, and how far either side of the line they stand: a gate at each end. */
const look = { crew: 1500, reach: 6000, ring: 28, marker: { least: 0.5, far: 130, most: 5 }, smoke: { scale: 18, spread: 4, aside: 22 } };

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

type Aim = ReturnType<DangerClose['aimAt']>;
const ringColors: Record<Aim, number> = { line: 0x4dff6a, crew: 0xff3b30, off: 0xffffff };

export class DangerRenderer {
  private crew: { plain: PersonActor; red: PersonActor | null; clear: Entity; hold: Entity }[] = [];
  private panels: Entity[] = [];
  /** The drop's ring in each color, the blocks of each made when first needed. */
  private ring: Partial<Record<Aim, Entity[]>> = {};
  /** A column each side of the line at each end: orange where it starts, blue where it ends. */
  private smoke: { column: Smoke; kind: 'orange' | 'blue'; end: 'from' | 'to'; side: number }[] = [];
  private cloud: PuffCloud | null = null;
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
      e.setEulerAngles(0, (-a * 180) / Math.PI, 0);
    });
  }

  update(dt: number, camera: { x: number; z: number }, game: DangerClose | null) {
    this.time += dt;
    const near = game && Math.hypot(game.site.fire.x - camera.x, game.site.fire.z - camera.z) < look.reach ? game : null;
    this.drawCrew(dt, camera, near);
    this.drawLine(dt, near);
  }

  private drawCrew(dt: number, camera: { x: number; z: number }, game: DangerClose | null) {
    if (game && !this.crew.length)
      this.crew = crewNames.map((name, i) => ({ plain: new PersonActor(this.app, `hotshot-${name}`, personModel(hotshot(i, false)), i), red: null, clear: this.add('Crew clear', diamond(0x58e07a)), hold: this.add('Crew on the line', diamond(0xff4a3a)) }));
    this.crew.forEach((a, i) => {
      const c = game?.crew[i];
      const d = c ? Math.hypot(c.x - camera.x, c.z - camera.z) : Infinity;
      const seen = d < look.crew;
      if (c?.painted && seen) a.red ??= new PersonActor(this.app, `hotshot-red-${c.name}`, personModel(hotshot(i, true)), i);
      const person = c?.painted && a.red ? a.red : a.plain;
      for (const p of [a.plain, a.red]) if (p) p.visible = seen && p === person;
      const off = c && game ? offLine(game.stretch, c) : 0;
      const safe = !!game && off >= dangerCloseRules.offsets[Math.min(game.drop, 2)] - 3;
      a.clear.enabled = !!c && safe;
      a.hold.enabled = !!c && !safe;
      if (!c) return;
      const y = this.ground(c.x, c.z);
      // Bigger the farther off you are, so they show from the cockpit.
      const size = Math.min(look.marker.most, Math.max(look.marker.least, d / look.marker.far));
      const mark = safe ? a.clear : a.hold;
      mark.setPosition(c.x, y + 2.3 + size * 0.3, c.z);
      mark.setEulerAngles(0, this.time * 90, 0);
      mark.setLocalScale(size, size, size);
      if (!seen) return;
      const height = 1.7;
      const still = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height };
      if (c.down > 0) {
        person.apply(person.animator.update(dt, { ...still, tumble: { mode: 'flop', energy: 0, seed: i } }));
        person.tumble(new Vec3(c.x, y + 0.15, c.z), new Quat().setFromEulerAngles(-90, i * 47, 0));
        return;
      }
      // Teo waves you in once the line's clear.
      const wave = i === 0 && !!game?.cleared && c.speed === 0;
      person.apply(person.animator.update(dt, { ...still, forward: c.speed, yaw: c.yaw, ...(wave ? { gesture: 'wave' as const } : {}) }));
      person.stand(c.x, y, c.z, c.yaw);
    });
  }

  private drawLine(dt: number, game: DangerClose | null) {
    const s = game?.stretch;
    const points = s ? checkPoints(s).filter((_, k) => k % 2 === 0) : [];
    while (this.panels.length < points.length) this.panels.push(this.add('Line panel', block(5, 0.25, 11, 0xff8a1e), seenThroughMaterial()));
    this.panels.forEach((e, k) => {
      const p = points[k];
      // Coated, a panel's under the retardant.
      e.enabled = !!p && !!game && !game.coat[Math.min(game.drop, 2)][k * 2];
      if (!p || !s) return;
      const ahead = this.ground(p.x + s.dir.x * 3, p.z + s.dir.z * 3),
        behind = this.ground(p.x - s.dir.x * 3, p.z - s.dir.z * 3);
      e.setPosition(p.x, this.ground(p.x, p.z) + 0.25, p.z);
      e.setEulerAngles((Math.atan2(ahead - behind, 6) * 180) / Math.PI, (Math.atan2(-s.dir.x, -s.dir.z) * 180) / Math.PI, 0);
    });
    if (game) this.cloud ??= new PuffCloud(this.app);
    const cloud = this.cloud;
    if (!cloud) return;
    cloud.clear();
    if (game && !this.smoke.length)
      for (const [kind, end] of [['orange', 'from'], ['blue', 'to']] as const)
        for (const side of [-1, 1]) this.smoke.push({ column: new Smoke(this.app, { ...look.smoke, cloud }), kind, end, side });
    const still = new V3(0, 0, 0);
    for (const { column, kind, end, side } of this.smoke) {
      if (!s) {
        column.update(dt, null, still, still);
        continue;
      }
      const x = s[end].x + s.out.x * look.smoke.aside * side,
        z = s[end].z + s.out.z * look.smoke.aside * side;
      column.update(dt, kind, new V3(x, this.ground(x, z) + 0.3, z), still);
    }
    cloud.flush();
  }

  /** What's drawn, for checking in the browser. */
  get drawn() {
    return { crew: this.crew.filter((a) => a.plain.root.enabled || a.red?.root.enabled).length, panels: this.panels.filter((e) => e.enabled).length, ring: (Object.keys(this.ring) as Aim[]).find((k) => this.ring[k]![0].enabled) ?? null };
  }
}
