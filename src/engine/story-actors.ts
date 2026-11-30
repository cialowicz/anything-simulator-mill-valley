// Draws the story in the world: its six people standing at their places (a yellow "!" over
// anyone with news), the pickups (slime samples, first-aid kits and golden acorns, spinning),
// and a gold beacon of light over the current objective.
import { watchedBy } from '../gameplay/notice';
import { type AppBase, Entity, type Mesh } from 'playcanvas';
import { characterIds, type CharacterId, type ItemId, type Story } from '../gameplay/story';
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

  update(dt: number, camera: { x: number; z: number }, target: { x: number; z: number } | null) {
    this.time += dt;
    const near = (q: { x: number; z: number }, range: number) => Math.hypot(q.x - camera.x, q.z - camera.z) < range;
    for (const id of characterIds) {
      const c = this.story.map.characters[id];
      let p = this.people.get(id);
      if (!near(c, 300)) {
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
