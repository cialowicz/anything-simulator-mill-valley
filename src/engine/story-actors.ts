// Draws the story in the world: its six people standing at their places (a yellow "!" over
// anyone with news), the pickups (slime samples, first-aid kits and golden acorns, spinning),
// and a gold beacon of light over the current objective.
import { watchedBy } from '../gameplay/notice';
import { type AppBase, Entity, type Mesh } from 'playcanvas';
import { characterIds, type CharacterId, type ItemId, type Story } from '../gameplay/story';
import { slicks, standing } from '../gameplay/climb';
import type { PhysicsWorld } from '../physics/world';
import { MeshData } from '../world/lowpoly';
import { V3 } from '../physics/math';
import { personModel, type PersonLook } from '../world/models';
import { PersonActor } from './actors';
import { glowMaterial, meshEntity, toMesh } from './meshes';

const looks: Record<CharacterId, PersonLook> = {
  mayor: { skin: 0xc68a62, hair: 0x2b1d14, shirt: 0x7a2e4a, pants: 0x2d2a33, shoes: 0x1b1b1b, height: 1.68, build: 0.45, hairStyle: 'long', glasses: 'round' },
  scientist: { skin: 0x9a6a4a, hair: 0x141010, shirt: 0xf2f0ea, pants: 0x3a4a6b, shoes: 0x5a3a28, height: 1.62, build: 0.3, hairStyle: 'ponytail', glasses: 'square' },
  mechanic: { skin: 0x5e3b28, hair: 0x101010, shirt: 0x2f5a8a, pants: 0x2f5a8a, shoes: 0x2a2a2a, height: 1.75, build: 0.7, hairStyle: 'cap', cap: 0xd2452c },
  coach: { skin: 0xe0b48e, hair: 0x6a4a2a, shirt: 0xd23c2c, pants: 0x1d2a44, shoes: 0xf0f0f0, height: 1.8, build: 0.6, hairStyle: 'cap', cap: 0x1d2a44, beard: 'stubble' },
  ranger: { skin: 0xa77450, hair: 0x2a1a10, shirt: 0x6b7a3a, pants: 0x5a4a32, shoes: 0x3a2a1a, height: 1.83, build: 0.6, hairStyle: 'short', beard: 'full' },
  pilot: { skin: 0xf0c9a8, hair: 0xd8c08a, shirt: 0x3a6fb0, pants: 0x2a2a2a, shoes: 0x1a1a1a, height: 1.7, build: 0.4, hairStyle: 'short', glasses: 'sunglasses' },
};

function itemModel(item: ItemId) {
  const m = new MeshData();
  if (item === 'acorn') {
    m.blob(0, 0.13, 0, 0.12, 0.15, 0.12, { bottom: 0xb8862c, top: 0xffd75a }, 6);
    m.blob(0, 0.27, 0, 0.14, 0.06, 0.14, 0x8a5a24, 6);
    m.cylinder([0, 0.31, 0], [0.02, 0.38, 0], 0.02, 0.015, 4, 0x6a4420);
  } else if (item === 'firstAid') {
    m.box(0, 0.2, 0, 0.5, 0.36, 0.3, 0xf4f1ea);
    m.box(0, 0.2, -0.155, 0.1, 0.26, 0.02, 0xd02a2a);
    m.box(0, 0.2, -0.155, 0.26, 0.1, 0.02, 0xd02a2a);
    m.box(0, 0.2, 0.155, 0.1, 0.26, 0.02, 0xd02a2a);
    m.box(0, 0.2, 0.155, 0.26, 0.1, 0.02, 0xd02a2a);
    m.box(0, 0.41, 0, 0.18, 0.05, 0.05, 0x8a8a8a);
  } else {
    // A jar of glowing goo.
    m.cylinder([0, 0, 0], [0, 0.32, 0], 0.14, 0.14, 8, { bottom: 0x3c8f2e, top: 0x9cf070 });
    m.cylinder([0, 0.32, 0], [0, 0.38, 0], 0.1, 0.1, 8, 0x6a6a6a);
  }
  return m;
}

/**
 * The Wreck's barricade across the grade (specs/22-story.md#the-climb): a fallen redwood
 * along the model's x, and two burnt-out cars against it, as its colliders are in
 * src/gameplay/climb.ts.
 */
function barricadeModel() {
  const m = new MeshData();
  m.cylinder([-6.2, 0.75, 0], [6.2, 0.7, 0], 0.8, 0.7, 9, { bottom: 0x3e2718, top: 0x6a4428 });
  // Cut ends, and a broken branch or two.
  m.cylinder([-6.25, 0.75, 0], [-6.15, 0.75, 0], 0.72, 0.72, 9, 0xc49a6a);
  m.cylinder([6.15, 0.7, 0], [6.25, 0.7, 0], 0.62, 0.62, 9, 0xc49a6a);
  m.cylinder([-1.5, 1.2, 0.2], [-0.6, 2.4, 0.9], 0.16, 0.08, 5, 0x4a3020);
  m.cylinder([3.2, 1.1, -0.2], [4.1, 2.1, -1.1], 0.14, 0.06, 5, 0x4a3020);
  for (const [x, z, turn] of [
    [-2.6, 1.6, 0.12],
    [2.8, -1.5, -0.18],
  ]) {
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const at = (dx: number, dz: number): [number, number] => [x + dx * c + dz * s, z - dx * s + dz * c];
    // A charred body and cabin, with dark holes for windows and wheels gone to rims.
    const [bx, bz] = at(0, 0);
    m.box(bx, 0.75, bz, 4.1, 0.8, 1.8, { bottom: 0x1c1a18, top: 0x3a332c });
    const [cx, cz] = at(-0.3, 0);
    m.box(cx, 1.45, cz, 2.2, 0.62, 1.6, 0x2a2622, [0.82, 0.88]);
    for (const [dx, dz] of [
      [-1.3, 0.9],
      [1.3, 0.9],
      [-1.3, -0.9],
      [1.3, -0.9],
    ]) {
      const [wx, wz] = at(dx, dz);
      m.cylinder([wx, 0.35, wz - 0.1], [wx, 0.35, wz + 0.1], 0.3, 0.3, 7, 0x4a4440);
    }
  }
  return m;
}

/** A slick of goo on the road, 7 m across, its blobs following the ground (`lift` per blob). */
function slickModel(blobs: [number, number, number][]) {
  const m = new MeshData();
  blobs.forEach(([x, y, z], k) => {
    // Puddles of different sizes, lumpy, with a bubble or two on top.
    const r = 1.7 + ((k * 7) % 5) * 0.25;
    m.blob(x, y, z, r, 0.16, r * 0.85, { bottom: 0x1f4a17, top: 0x4f9a2e }, 7);
    m.blob(x + r * 0.3, y + 0.14, z - r * 0.2, r * 0.45, 0.08, r * 0.4, { bottom: 0x3f7f25, top: 0x7ad04a }, 6);
    if (k % 2 === 0) m.blob(x - r * 0.35, y + 0.2, z + r * 0.3, 0.18, 0.14, 0.18, 0x9be86a, 5);
  });
  return m;
}

/** Where a lob of goo will land (specs/22-story.md#the-nest-fight): a ring 1 m across, lying flat, drawn glowing. */
function ringModel() {
  const m = new MeshData();
  const n = 20;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2,
      b = ((k + 1) / n) * Math.PI * 2;
    m.cylinder([Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], [Math.cos(b) * 0.5, 0.02, Math.sin(b) * 0.5], 0.025, 0.025, 4, 0xffb02a);
  }
  return m;
}

/** A ball of goo in the air. */
function lobModel() {
  const m = new MeshData();
  m.blob(0, 0, 0, 0.6, 0.55, 0.6, { bottom: 0x2f6e22, top: 0x9be86a }, 7);
  return m;
}

/** A chunky exclamation mark, 0.6 m tall, standing on y = 0. */
function markModel() {
  const m = new MeshData();
  m.box(0, 0.4, 0, 0.12, 0.4, 0.12, 0xffd23a, [1.3, 1.3]);
  m.box(0, 0.08, 0, 0.13, 0.13, 0.13, 0xffd23a);
  return m;
}

export class StoryRenderer {
  private people = new Map<CharacterId, { actor: PersonActor; mark: Entity; yaw: number; greeted: boolean; wave: number }>();
  /** Where the players on foot stand (you and the others): each character turns to the nearest, the same one on every device. */
  players: () => { x: number; y: number; z: number }[] = () => [];
  /** Who the hero is talking with. */
  talking: () => CharacterId | null = () => null;
  private items = new Map<number, Entity>();
  private meshes = new Map<string, Mesh>();
  private beacon: Entity;
  private time = 0;
  /** The climb's barricade and goo, while they lie on the road. */
  private barricade: Entity | null = null;
  private slicks: Entity[] = [];
  /** The nest fight: rings where goo will land, the balls in the air, and the puddles. */
  private rings: Entity[] = [];
  private fills: Entity[] = [];
  private balls: Entity[] = [];
  private pools: Entity[] = [];

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    private readonly story: Story,
  ) {
    const beam = new MeshData();
    beam.cylinder([0, 0, 0], [0, 120, 0], 1.6, 0.9, 8, { bottom: 0xffd23a, top: 0xfff2b0 });
    this.beacon = meshEntity(app.graphicsDevice, 'Objective beacon', toMesh(app.graphicsDevice, beam), {
      castShadows: false,
      receiveShadows: false,
      material: glowMaterial(),
    });
    this.beacon.enabled = false;
    app.root.addChild(this.beacon);
  }

  private mesh(key: string, build: () => MeshData) {
    let m = this.meshes.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, build());
      m.incRefCount();
      this.meshes.set(key, m);
    }
    return m;
  }

  /** The climb's barricade and goo slicks, drawn while they stand (specs/22-story.md#the-climb). */
  private climb(near: (q: { x: number; z: number }, range: number) => boolean) {
    const map = this.story.map;
    const p = this.story.progress;
    const w = map.climb[0];
    const wreck = Boolean(w) && standing(p, 0) && near(w, 600);
    if (wreck && !this.barricade) {
      this.barricade = meshEntity(this.app.graphicsDevice, 'Barricade', this.mesh('barricade', barricadeModel));
      this.app.root.addChild(this.barricade);
      this.barricade.setPosition(w.x, this.world.ground(w.x, w.z, 1e4).y, w.z);
      this.barricade.setEulerAngles(0, (Math.atan2(-w.dx, -w.dz) * 180) / Math.PI, 0);
    } else if (!wreck && this.barricade) {
      this.barricade.destroy();
      this.barricade = null;
    }
    const goo = map.climb[2];
    const sticky = Boolean(goo) && standing(p, 2) && near(goo, 600);
    if (sticky && !this.slicks.length)
      for (const s of slicks(map)) {
        const base = this.world.ground(s.x, s.z, 1e4).y;
        // Blobs around the middle, each at the ground under it.
        const blobs: [number, number, number][] = [[0, 0, 0], ...Array.from({ length: 6 }, (_, k) => [Math.cos(k * 1.05) * 3.6, 0, Math.sin(k * 1.05) * 3.6] as [number, number, number])].map(([x, , z]) => [x, this.world.ground(s.x + x, s.z + z, 1e4).y - base + 0.02, z]);
        const e = meshEntity(this.app.graphicsDevice, 'Goo slick', toMesh(this.app.graphicsDevice, slickModel(blobs)), { castShadows: false });
        this.app.root.addChild(e);
        e.setPosition(s.x, base, s.z);
        this.slicks.push(e);
      }
    else if (!sticky && this.slicks.length) {
      for (const e of this.slicks) e.destroy();
      this.slicks = [];
    }
  }

  /** Entity `i` of a pool, made the first time it's wanted; the rest hidden. */
  private pooled(list: Entity[], count: number, make: () => Entity) {
    while (list.length < count) {
      const e = make();
      this.app.root.addChild(e);
      list.push(e);
    }
    list.forEach((e, i) => (e.enabled = i < count));
    return list;
  }

  /** The goo the nest lobs (specs/22-story.md#the-nest-fight): its rings, flight and puddles. */
  private nestFight(time: number) {
    const fx = this.story.nestFx;
    const nest = this.story.map.nest;
    const g = (x: number, z: number) => this.world.ground(x, z, 1e4).y;
    const rings = fx.rings(time);
    const glow = { castShadows: false, receiveShadows: false, material: glowMaterial() };
    this.pooled(this.rings, rings.length, () => meshEntity(this.app.graphicsDevice, 'Goo ring', this.mesh('goo-ring', ringModel), glow));
    this.pooled(this.fills, rings.length, () => meshEntity(this.app.graphicsDevice, 'Goo ring fill', this.mesh('goo-ring', ringModel), glow));
    this.pooled(this.balls, rings.length, () => meshEntity(this.app.graphicsDevice, 'Goo lob', this.mesh('goo-lob', lobModel)));
    const top = g(nest.x, nest.z) + 3.6;
    rings.forEach((r, i) => {
      const y = g(r.x, r.z) + 0.05;
      const d = r.radius * 2;
      this.rings[i].setPosition(r.x, y, r.z);
      this.rings[i].setLocalScale(d, 1, d);
      // A second ring closing in as it comes down.
      const f = d * Math.max(0.05, 1 - r.done);
      this.fills[i].setPosition(r.x, y, r.z);
      this.fills[i].setLocalScale(f, 1, f);
      // The ball, on an arc from the top of the nest.
      const t = r.done;
      const bx = nest.x + (r.x - nest.x) * t,
        bz = nest.z + (r.z - nest.z) * t;
      const by = top + (y - top) * t + Math.sin(Math.PI * t) * 14;
      this.balls[i].setPosition(bx, by, bz);
    });
    const pools = fx.puddles(time);
    this.pooled(this.pools, pools.length, () => meshEntity(this.app.graphicsDevice, 'Goo puddle', this.mesh('goo-puddle', () => slickModel([[0, 0, 0]])), { castShadows: false }));
    pools.forEach((p, i) => {
      const s = (p.radius / 2.2) * Math.min(1, p.left / 1.5);
      this.pools[i].setPosition(p.x, g(p.x, p.z) + 0.02, p.z);
      this.pools[i].setLocalScale(s, 1, s);
    });
  }

  update(dt: number, camera: { x: number; z: number }, target: { x: number; z: number } | null) {
    this.time += dt;
    this.nestFight(this.story.clockTime);
    const near = (q: { x: number; z: number }, range: number) => Math.hypot(q.x - camera.x, q.z - camera.z) < range;
    this.climb(near);
    for (const id of characterIds) {
      const c = this.story.map.characters[id];
      let p = this.people.get(id);
      // Ranger Kai is up the grade with someone (specs/22-story.md#ranger-kai-rides-along).
      if (!near(c, 300) || (id === 'ranger' && this.story.kaiAway)) {
        if (p) p.actor.visible = false;
        continue;
      }
      if (!p) {
        const look = looks[id];
        const actor = new PersonActor(this.app, `story-${id}`, personModel(look));
        const mark = meshEntity(this.app.graphicsDevice, 'News', this.mesh('mark', markModel), { castShadows: false, material: glowMaterial() });
        actor.root.addChild(mark);
        mark.setLocalPosition(0, look.height + 0.45, 0);
        this.people.set(id, (p = { actor, mark, yaw: c.yaw, greeted: false, wave: 0 }));
      }
      p.actor.visible = true;
      // Within 8 m they turn to face you, waving the first time; talking, they gesture.
      const ground = this.world.ground(c.x, c.z, 1e4).y;
      const hero = watchedBy(this.players(), c, Infinity);
      const distance = hero ? Math.hypot(hero.x - c.x, hero.z - c.z) : Infinity;
      if (distance > 15) p.greeted = false;
      if (distance < 8 && !p.greeted) [p.greeted, p.wave] = [true, 1.5];
      p.wave = Math.max(0, p.wave - dt);
      const want = hero && distance < 8 ? Math.atan2(-(hero.x - c.x), -(hero.z - c.z)) : c.yaw;
      p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * (1 - Math.exp(-dt * 3));
      const cos = Math.cos(p.yaw),
        sin = Math.sin(p.yaw);
      const lookAt =
        hero && distance < 10
          ? new V3((hero.x - c.x) * cos - (hero.z - c.z) * sin, hero.y + 1.5 - ground, (hero.x - c.x) * sin + (hero.z - c.z) * cos)
          : undefined;
      const gesture = this.talking() === id ? 'talk' : p.wave > 0 ? 'wave' : undefined;
      p.actor.apply(p.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: looks[id].height, yaw: p.yaw, lookAt, gesture }));
      p.actor.stand(c.x, ground, c.z, p.yaw);
      p.mark.enabled = this.story.hasNews(id);
      p.mark.setLocalEulerAngles(0, this.time * 120, 0);
      p.mark.setLocalPosition(0, looks[id].height + 0.45 + Math.sin(this.time * 3) * 0.08, 0);
    }
    // Pickups, spinning and bobbing.
    const live = new Set<number>();
    for (const pick of this.story.pickups) {
      if (!near(pick, 200)) continue;
      live.add(pick.id);
      let e = this.items.get(pick.id);
      if (!e) {
        e = meshEntity(this.app.graphicsDevice, 'Pickup', this.mesh(pick.item, () => itemModel(pick.item)), {
          castShadows: false,
          material: pick.item === 'acorn' ? glowMaterial() : undefined,
        });
        this.app.root.addChild(e);
        this.items.set(pick.id, e);
      }
      const y = this.world.ground(pick.x, pick.z, 1e4).y;
      e.setPosition(pick.x, y + 0.35 + Math.sin(this.time * 2.5 + pick.id) * 0.1, pick.z);
      e.setEulerAngles(0, this.time * 90 + pick.id * 40, 0);
      const s = pick.item === 'acorn' ? 1.6 : 1;
      e.setLocalScale(s, s, s);
    }
    for (const [id, e] of this.items)
      if (!live.has(id)) {
        e.destroy();
        this.items.delete(id);
      }
    // The beacon: shown from afar, hidden once you're close enough to see what it marks.
    const show = target !== null && !near(target, 30);
    this.beacon.enabled = show;
    if (show) {
      const y = this.world.ground(target!.x, target!.z, 1e4).y;
      this.beacon.setPosition(target!.x, y, target!.z);
      const pulse = 1 + Math.sin(this.time * 2) * 0.15;
      this.beacon.setLocalScale(pulse, 1, pulse);
    }
  }
}
