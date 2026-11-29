// Cartoon blood for Mesozoic Mountain's predators (specs/45-mesozoic-mountain.md#being-attacked):
// a burst of low-poly drops that splash where they land, and, for a T. rex or mosasaur bite,
// the character in two halves. Drawn only with Settings → Blood and gore on.
import { type AppBase, type Entity, type Mesh } from 'playcanvas';
import type { PhysicsWorld } from '../physics/world';
import { MeshData } from '../world/lowpoly';
import { personModel, type PersonLook } from '../world/models';
import { PersonActor } from './actors';
import { meshEntity, toMesh } from './meshes';

export const goreRules = {
  drops: 36,
  /** Seconds the splashes and halves lie there. */
  stay: 20,
  gravity: 9.8,
};

const blood = 0xa3100f;

interface Drop {
  e: Entity;
  vx: number;
  vy: number;
  vz: number;
  landed: boolean;
}

/** Half a character, thrown and tumbling until it lies still. */
interface Half {
  actor: PersonActor;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  /** How far above the ground its origin rests lying down. */
  rest: number;
}

interface Spill {
  age: number;
  drops: Drop[];
  halves: Half[];
}

export class Gore {
  private readonly spills: Spill[] = [];
  private readonly drop: Mesh;
  private readonly splat: Mesh;
  private readonly cut: Mesh;
  private seed = 7;

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
  ) {
    const make = (m: MeshData) => {
      const mesh = toMesh(app.graphicsDevice, m);
      mesh.incRefCount();
      return mesh;
    };
    this.drop = make(new MeshData().box(0, 0, 0, 0.09, 0.09, 0.09, blood));
    this.splat = make(new MeshData().cylinder([0, 0, 0], [0, 0.015, 0], 0.22, 0.18, 7, blood));
    this.cut = make(new MeshData().cylinder([0, -0.02, 0], [0, 0.02, 0], 0.17, 0.17, 8, blood));
  }

  /** For checks: how many spills are drawn, and how many halves among them. */
  get drawn() {
    return { spills: this.spills.length, halves: this.spills.reduce((n, s) => n + s.halves.length, 0) };
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** A bite at `at` (the character's feet); `halved` cuts the character wearing `look` in two. */
  bite(at: { x: number; y: number; z: number; yaw: number }, look: PersonLook | null) {
    const drops: Drop[] = [];
    for (let i = 0; i < goreRules.drops; i++) {
      const e = meshEntity(this.app.graphicsDevice, 'Blood', this.drop, { castShadows: false });
      e.setPosition(at.x, at.y + 1, at.z);
      this.app.root.addChild(e);
      const a = this.random() * Math.PI * 2,
        v = 0.5 + this.random() * 3;
      drops.push({ e, vx: Math.cos(a) * v, vy: 1 + this.random() * 4, vz: Math.sin(a) * v, landed: false });
    }
    const halves: Half[] = [];
    if (look) {
      const model = personModel(look);
      const hip = model.parts.torso.pivot[1];
      for (const upper of [true, false]) {
        const actor = new PersonActor(this.app, `gore:${JSON.stringify(look)}`, model);
        // One keeps the legs, the other everything above the waist.
        for (const name of upper ? (['leftThigh', 'rightThigh'] as const) : (['torso'] as const)) actor.part(name).enabled = false;
        const end = meshEntity(this.app.graphicsDevice, 'Cut', this.cut, { castShadows: false });
        end.setLocalPosition(0, hip, 0);
        actor.root.addChild(end);
        const side = upper ? 1 : -1;
        halves.push({
          actor,
          x: at.x,
          y: at.y + (upper ? 0.5 : 0),
          z: at.z,
          yaw: at.yaw,
          tilt: 0,
          vx: Math.cos(at.yaw) * side * (1 + this.random()),
          vy: upper ? 3.5 : 0.8,
          vz: -Math.sin(at.yaw) * side * (1 + this.random()),
          spin: side * (upper ? 3.5 : 2),
          rest: 0.12,
        });
      }
    }
    this.spills.push({ age: 0, drops, halves });
  }

  update(dt: number) {
    const ground = (x: number, z: number, y: number) => this.world.ground(x, z, y + 1).y;
    for (let i = this.spills.length - 1; i >= 0; i--) {
      const s = this.spills[i];
      s.age += dt;
      if (s.age > goreRules.stay) {
        for (const d of s.drops) d.e.destroy();
        for (const h of s.halves) h.actor.root.destroy();
        this.spills.splice(i, 1);
        continue;
      }
      for (const d of s.drops) {
        if (d.landed) continue;
        const p = d.e.getPosition();
        d.vy -= goreRules.gravity * dt;
        const x = p.x + d.vx * dt,
          y = p.y + d.vy * dt,
          z = p.z + d.vz * dt;
        const floor = ground(x, z, p.y);
        if (y <= floor) {
          // A splash where it lands.
          d.landed = true;
          d.e.render!.meshInstances[0].mesh = this.splat;
          d.e.setPosition(x, floor + 0.01, z);
          const k = 0.4 + this.random() * 0.8;
          d.e.setLocalScale(k, 1, k);
        } else d.e.setPosition(x, y, z);
      }
      for (const h of s.halves) {
        const floor = ground(h.x, h.z, h.y) + h.rest;
        if (h.y > floor || h.vy > 0) {
          h.vy -= goreRules.gravity * dt;
          h.x += h.vx * dt;
          h.y = Math.max(floor, h.y + h.vy * dt);
          h.z += h.vz * dt;
          h.tilt = Math.max(-90, Math.min(90, h.tilt + h.spin * dt * 57));
          if (h.y === floor) h.vy = 0;
        } else {
          h.tilt = Math.sign(h.spin) * 90;
          h.vx = h.vz = 0;
        }
        h.actor.root.setPosition(h.x, h.y, h.z);
        h.actor.root.setEulerAngles(h.tilt, (h.yaw * 180) / Math.PI, 0);
      }
    }
  }
}

