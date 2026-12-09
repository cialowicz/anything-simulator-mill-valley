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
import { boatModel, carModel, personModel, type PersonLook } from '../world/models';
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
  driver: [{ skin: 0xc68a62, hair: 0x3a2a20, shirt: 0x5a7a4a, pants: 0x3a3a40, shoes: 0x2a2018, height: 1.74, build: 0.6, hairStyle: 'short' }],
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

  update(dt: number, eye: { x: number; y: number; z: number }, game: Simulation) {
    this.time += dt;
    const near = Math.hypot(eye.x - this.hq.x, eye.z - this.hq.z) < 120 && Math.abs(eye.y - this.hq.plaza - heroHQRules.observation) < 40;
    this.nova.visible = near;
    this.mark.enabled = near && !this.rescues.running && this.rescues.hasNews(game.hero);
    for (const d of this.doors) d.enabled = near;
    if (this.table) this.table.enabled = near;
    if (this.lights) this.lights.enabled = near;
    if (this.board) this.board.enabled = near;
    if (near) this.drawRoom(dt, game);
    this.drawScene(dt, eye, game);
  }

  private drawRoom(dt: number, game: Simulation) {
    if (!this.table) this.buildTable();
    this.drawLights();
    this.drawBoard();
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
    const want = new Set(props.map((p) => p.key));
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
    a.apply(a.animator.update(dt, { forward: p.speed ?? 0, side: 0, airborne: false, vy: 0, swimming, height: look.height, yaw: p.yaw, ...(p.wave ? { gesture: 'wave' as const } : {}) }));
    a.stand(p.x, p.y, p.z, p.yaw);
  }

  private prop(p: SceneProp, game: Simulation) {
    let e = this.props.get(p.key);
    if (!e) {
      const mesh = p.kind === 'ambulance' ? ambulanceModel() : capsizedModel();
      e = meshEntity(this.app.graphicsDevice, `Rescue ${p.kind}`, mesh);
      this.app.root.addChild(e);
      this.props.set(p.key, e);
    }
    const y = p.kind === 'capsized' ? game.world.waterLevel + Math.sin(this.time * 1.3) * 0.08 : this.heightAt(p.x, p.z);
    e.setPosition(p.x, y, p.z);
    e.setEulerAngles(0, (p.yaw * 180) / Math.PI, 0);
  }
}
