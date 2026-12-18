import { type AppBase, type Entity, Vec3 } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import { impactRadius, playDinos, snout, type DinoEffect, type DinoFrame, type DinoTown } from '../gameplay/play-dino';
import { shakeRules, type Shake } from '../gameplay/shake';
import { MeshData } from '../world/lowpoly';
import { meshEntity } from './meshes';
import { DinoActor } from './dinos';

type Position = { x: number; y: number; z: number; yaw: number };
export class PlayerDino {
  actor?: DinoActor;
  constructor(private readonly app: AppBase) {}
  draw(at: Position, frame: DinoFrame | undefined, now: number, rich = false) {
    if (this.actor && frame?.species !== this.actor.species) this.destroy();
    if (!frame) return;
    const d = (this.actor ??= new DinoActor(this.app, frame.species, false));
    d.root.name = 'Player dinosaur';
    d.detail(rich);
    const { x, y, z, yaw } = at;
    d.update(
      {
        id: -1,
        x,
        y,
        z,
        yaw,
        speed: frame.speed,
        distance: frame.distance,
        since: frame.since,
        state: frame.move ?? (frame.speed > 0.1 ? 'walk' : 'watch'),
      },
      now,
      undefined,
      0,
    );
  }
  destroy() {
    this.actor?.destroy();
    this.actor = undefined;
  }
}

function sandwich() {
  const mesh = new MeshData();
  mesh.box(0, 0.07, 0, 0.51, 0.11, 0.42, 0xe9aa55);
  mesh.box(0, 0.145, 0, 0.55, 0.05, 0.46, 0x76b53a);
  mesh.box(0, 0.2, 0, 0.48, 0.07, 0.43, 0xc84a2f);
  mesh.box(0, 0.25, 0, 0.53, 0.04, 0.46, 0xffd13a);
  mesh.box(0, 0.34, 0, 0.51, 0.15, 0.42, 0xffc36f, [0.79, 0.78]);
  return mesh;
}

export class DinoSnacks {
  private readonly items = new Map<number, Entity>();
  private readonly bits: { node: Entity; age: number; origin: Vec3; v: Vec3; size: number }[] = [];
  private readonly bites: { node: Entity; age: number; at: Vec3 }[] = [];
  constructor(private readonly app: AppBase) {}

  update(dt: number, town: DinoTown, player: PlayerDino, listener: Position, audio: SoundSystem, shake: Shake) {
    if (!town.food.length && !this.items.size && !town.effects.length && !this.bits.length && !this.bites.length) return;
    for (const [id, node] of this.items)
      if (!town.food.some((f) => f.id === id)) {
        node.destroy();
        this.items.delete(id);
      }
    for (const f of town.food) {
      let item = this.items.get(f.id);
      if (!item) {
        item = meshEntity(this.app.graphicsDevice, 'Sandwich', sandwich());
        this.app.root.addChild(item);
        this.items.set(f.id, item);
      }
      item.setPosition(f.x, f.y + 0.09 + 0.075 * Math.sin(5 * f.life), f.z);
      item.setEulerAngles(0, f.life * 50, 0);
    }
    for (const a of town.effects.splice(0)) this.show(a, player, listener, audio, shake);
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i],
        t = (b.age += dt);
      if (t >= 0.52) {
        b.node.destroy();
        this.bits.splice(i, 1);
        continue;
      }
      b.node.setPosition(b.origin.x + t * b.v.x, b.origin.y + t * b.v.y - 4.9 * t * t, b.origin.z + t * b.v.z);
      const size = b.size * (1 - t / 0.52);
      b.node.setLocalScale(size, size, size);
      b.node.setEulerAngles(t * 490, t * 170, 0);
    }
    for (let i = this.bites.length - 1; i >= 0; i--) {
      const b = this.bites[i],
        t = (b.age += dt);
      if (t >= 0.22) {
        b.node.destroy();
        this.bites.splice(i, 1);
        continue;
      }
      b.node.setPosition(b.at.x, b.at.y + t, b.at.z);
      const k = 1 - t / 0.22;
      b.node.setLocalScale(k, k, k);
    }
  }

  private show(a: DinoEffect, player: PlayerDino, listener: Position, audio: SoundSystem, shake: Shake) {
    const range = Math.hypot(a.x - listener.x, a.z - listener.z);
    if (a.move === 'roar') return audio.dino(playDinos[a.species].call, a, undefined, a.species);
    if (a.move === 'swing') return audio.dino('swish', a);
    const bite = a.move === 'chomp',
      strength = Math.min(1, impactRadius(a) / 8);
    if (bite) {
      if (a.food === 'leaves') audio.step(false, 'grass', a, null, false, true);
      else audio.dino('bite', a, undefined, a.species);
      if (!a.food) return;
    } else if (a.move !== 'charge') {
      if (strength >= 0.6) audio.dino('step', a);
      else audio.land(strength, a);
      shake.footfall(range + (1 - strength) * shakeRules.stompReach);
    }
    if (range > 85) return;
    const tip = snout(a);
    const mouth = range < 2 && player.actor?.species === a.species ? player.actor.mouthPoint() : new Vec3(tip.x, a.y + 0.4, tip.z);
    const origin = bite ? mouth : new Vec3(a.x, a.y + 0.12, a.z);
    if (a.food === 'sandwich') {
      const node = meshEntity(this.app.graphicsDevice, 'Chomp', sandwich());
      this.app.root.addChild(node);
      this.bites.push({ node, age: 0, at: origin });
    }
    const count = bite ? 8 : a.move === 'charge' ? 3 : Math.ceil(4 + strength * 10);
    const data = new MeshData();
    data.box(0, 0, 0, 1, 1, 1, a.food === 'leaves' ? 0x90c349 : bite ? 0xffc969 : 0xcdb890);
    for (let i = 0; i < count && this.bits.length < 100; i++) {
      const node = meshEntity(this.app.graphicsDevice, 'Dino debris', data, { castShadows: false });
      this.app.root.addChild(node);
      const angle = i * 2.4,
        speed = bite ? 1.3 : 2 + strength * 7;
      const v = new Vec3(Math.cos(angle) * speed, 1.7 + (i % 3) * 0.6, Math.sin(angle) * speed);
      this.bits.push({ node, age: 0, origin, v, size: bite ? 0.12 : 0.1 + strength * 0.36 });
    }
  }
}
