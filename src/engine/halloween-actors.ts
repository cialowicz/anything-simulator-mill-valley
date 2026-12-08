// Renders autumn Halloween in Mill Valley (specs/52-autumn.md#halloween):
// - Depot Plaza harvest display (hay bales, giant prize pumpkin, string lights, jack-o'-lanterns)
// - Decorated houses' smashable jack-o'-lanterns, wind-swaying inflatables, skeletons, gravestones & cobwebs
// - Pooled trick-or-treater crowds walking door to door at dusk
// - Open walk-through haunted house at Mountain Home Inn with pop-out giant skeleton & candy bowl
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { MeshData, shade } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import {
  halloweenRules,
  type DecoratedHouse,
  type HauntedHouse,
  type InflatableKind,
  type TrickOrTreater,
} from '../gameplay/halloween';
import { glowMaterial, lowPolyMaterial, toMesh } from './meshes';
import { PersonActor } from './actors';
import { personModelFor } from './person-models';
import type { PersonLook } from '../world/models';

function jackOLanternMesh(): MeshData {
  const m = new MeshData();
  m.lump(0, 0.24, 0, 0.28, 0.23, 0.28, { bottom: 0xc25410, top: 0xe87a1c });
  m.box(0, 0.45, 0, 0.06, 0.1, 0.06, 0x3b6326);
  // Carved face triangles/eyes.
  m.box(-0.08, 0.27, 0.22, 0.06, 0.05, 0.04, 0x22140a);
  m.box(0.08, 0.27, 0.22, 0.06, 0.05, 0.04, 0x22140a);
  m.box(0, 0.18, 0.23, 0.14, 0.04, 0.04, 0x22140a);
  return m;
}

function candleGlowMesh(): MeshData {
  const m = new MeshData();
  m.box(0, 0.22, 0.24, 0.16, 0.12, 0.05, 0xffaa28);
  return m;
}

function inflatableMesh(kind: InflatableKind): MeshData {
  const m = new MeshData();
  if (kind === 'ghost') {
    m.lump(0, 0.85, 0, 0.55, 0.9, 0.52, { bottom: 0xdadce4, top: 0xf7f8fc });
    m.lump(0, 1.65, 0, 0.36, 0.36, 0.36, { bottom: 0xe4e6ee, top: 0xffffff });
    m.box(-0.12, 1.68, 0.3, 0.08, 0.09, 0.05, 0x18181e);
    m.box(0.12, 1.68, 0.3, 0.08, 0.09, 0.05, 0x18181e);
    return m;
  }
  if (kind === 'pumpkin') {
    m.lump(0, 0.85, 0, 0.9, 0.78, 0.9, { bottom: 0xc85510, top: 0xf27d18 });
    m.box(0, 1.62, 0, 0.16, 0.24, 0.16, 0x3b6628);
    m.box(-0.24, 0.98, 0.78, 0.16, 0.14, 0.08, 0x24140a);
    m.box(0.24, 0.98, 0.78, 0.16, 0.14, 0.08, 0x24140a);
    return m;
  }
  // Black cat.
  m.lump(0, 0.68, 0, 0.5, 0.68, 0.56, { bottom: 0x141418, top: 0x26262e });
  m.lump(0, 1.32, 0.1, 0.34, 0.32, 0.34, { bottom: 0x181820, top: 0x2a2a34 });
  m.cone([-0.18, 1.56, 0.1], [-0.22, 1.84, 0.1], 0.12, 4, 0x1b1b22);
  m.cone([0.18, 1.56, 0.1], [0.22, 1.84, 0.1], 0.12, 4, 0x1b1b22);
  m.box(-0.1, 1.35, 0.39, 0.08, 0.05, 0.05, 0xe8d030);
  m.box(0.1, 1.35, 0.39, 0.08, 0.05, 0.05, 0xe8d030);
  return m;
}

function skeletonPropMesh(giant = false): MeshData {
  const s = giant ? 2.1 : 1.0;
  const m = new MeshData();
  const bone = 0xe8e4d8;
  const dark = 0x1a1a1e;
  // Legs, pelvis, ribcage, arms, skull.
  m.box(-0.12 * s, 0.4 * s, 0, 0.07 * s, 0.75 * s, 0.07 * s, bone);
  m.box(0.12 * s, 0.4 * s, 0, 0.07 * s, 0.75 * s, 0.07 * s, bone);
  m.box(0, 0.85 * s, 0, 0.34 * s, 0.12 * s, 0.16 * s, bone);
  m.box(0, 1.15 * s, 0, 0.36 * s, 0.46 * s, 0.18 * s, bone);
  m.box(-0.26 * s, 1.1 * s, 0.06 * s, 0.07 * s, 0.55 * s, 0.07 * s, bone);
  m.box(0.26 * s, 1.1 * s, 0.06 * s, 0.07 * s, 0.55 * s, 0.07 * s, bone);
  m.lump(0, 1.56 * s, 0, 0.16 * s, 0.19 * s, 0.16 * s, { bottom: shade(bone, -0.15), top: bone });
  m.box(-0.05 * s, 1.58 * s, 0.13 * s, 0.05 * s, 0.05 * s, 0.04 * s, dark);
  m.box(0.05 * s, 1.58 * s, 0.13 * s, 0.05 * s, 0.05 * s, 0.04 * s, dark);
  return m;
}

function gravestoneMesh(): MeshData {
  const m = new MeshData();
  m.box(0, 0.42, 0, 0.55, 0.84, 0.14, 0x868a92);
  m.box(0.75, 0.32, 0.25, 0.46, 0.64, 0.12, 0x767a82);
  return m;
}

function depotPlazaHarvestMesh(): MeshData {
  const m = new MeshData();
  const hay = 0xd4aa4e;
  const hayDark = 0xb88f38;
  // Stacked hay bales around the plaza centerpiece.
  m.box(-1.8, 0.4, 0, 1.4, 0.8, 0.9, hay);
  m.box(1.8, 0.4, 0.2, 1.4, 0.8, 0.9, hayDark);
  m.box(0, 0.4, -1.6, 1.6, 0.8, 0.9, hay);
  m.box(-1.2, 1.15, -0.4, 1.2, 0.7, 0.85, hayDark);
  m.box(1.1, 1.15, -0.3, 1.2, 0.7, 0.85, hay);
  // Giant prize pumpkin on top!
  m.lump(0, 1.15, 0.3, 1.25, 1.05, 1.25, { bottom: 0xc85210, top: 0xf4841c });
  m.box(0, 2.15, 0.3, 0.18, 0.32, 0.18, 0x3b6424);
  // Surrounding smaller pumpkins.
  for (const [px, pz, r] of [
    [-2.4, 1.2, 0.38],
    [2.3, 1.3, 0.42],
    [0.8, 1.9, 0.34],
    [-0.9, 1.8, 0.36],
  ]) {
    m.lump(px, r * 0.85, pz, r, r * 0.82, r, { bottom: 0xc25410, top: 0xea7a1a });
  }
  return m;
}

function hauntedHouseMesh(): MeshData {
  const m = new MeshData();
  const wall = 0x2f2830;
  const trim = 0x1e1820;
  const roof = 0x221b26;
  const wood = 0x4b3828;
  // Open walk-through structure: floor porch, side walls with open front & back doorways,
  // interior haunted corridor partitions, and pitched dark gable roof overhead.
  // Porch & floor slab.
  m.box(0, 0.12, 0, 16, 0.24, 16, wood);
  // Left and right outer walls.
  m.box(-7.5, 2.2, 0, 0.5, 4.0, 15.5, wall);
  m.box(7.5, 2.2, 0, 0.5, 4.0, 15.5, wall);
  // Front wall with wide open center doorway (4 m wide).
  m.box(-4.8, 2.2, 7.5, 5.2, 4.0, 0.5, wall);
  m.box(4.8, 2.2, 7.5, 5.2, 4.0, 0.5, wall);
  m.box(0, 3.6, 7.5, 4.6, 1.2, 0.5, trim);
  // Back wall with open back-porch doorway.
  m.box(-4.8, 2.2, -7.5, 5.2, 4.0, 0.5, wall);
  m.box(4.8, 2.2, -7.5, 5.2, 4.0, 0.5, wall);
  m.box(0, 3.6, -7.5, 4.6, 1.2, 0.5, trim);
  // Interior spooky maze partitions (open zig-zag hallway).
  m.box(-2.5, 2.1, 2.6, 9.5, 3.8, 0.35, trim);
  m.box(2.5, 2.1, -2.4, 9.5, 3.8, 0.35, trim);
  // Roof canopy.
  m.box(0, 4.4, 0, 17.2, 0.45, 17.2, roof);
  // Front porch columns.
  m.box(-5.5, 2.1, 9.2, 0.3, 4.0, 0.3, trim);
  m.box(5.5, 2.1, 9.2, 0.3, 4.0, 0.3, trim);
  return m;
}

function trickOrTreaterLook(actor: TrickOrTreater): PersonLook {
  const skinTones = [0xf6d5b8, 0xd8a37f, 0xa66c43, 0xefc39c];
  const skin = skinTones[actor.id % skinTones.length];
  if (actor.parent) {
    return {
      skin,
      hair: 0x3b2a1e,
      hairStyle: actor.parentHat === 'witch' ? 'sunhat' : 'short',
      cap: actor.parentHat === 'witch' ? 0x221b28 : 0x3e5f8a,
      top: 'jacket',
      shirt: 0xd8cdb8,
      jacket: 0x6e4228,
      bottom: 'pants',
      pants: 0x2f3846,
      shoes: 0x2d241c,
      height: 1.72,
      build: 0.5,
      costume: actor.parentHat === 'cat' ? 'cat' : actor.parentHat === 'witch' ? 'witch' : 'none',
    };
  }
  return {
    skin,
    hair: 0x4a3224,
    hairStyle: 'short',
    shirt: 0xebe6da,
    pants: 0x34506e,
    shoes: 0x222326,
    height: 1.24 + (actor.id % 3) * 0.07,
    build: 0.45,
    costume: actor.costume,
    candyBag: actor.bag,
  };
}

export class HalloweenRenderer {
  private readonly root = new Entity('Halloween');
  private depotBuilt = false;
  private hauntedBuilt = false;
  private hauntedRoot: Entity | null = null;
  private giantSkeleton: Entity | null = null;
  private candyBowl: Entity | null = null;
  private readonly houseProps = new Map<number, { root: Entity; inflatable?: Entity; glow?: Entity }>();
  private readonly people = new Map<number, PersonActor>();
  private readonly meshCache = new Map<string, Mesh>();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {
    app.root.addChild(this.root);
    this.root.enabled = false;
  }

  private mesh(key: string, make: () => MeshData): Mesh {
    let m = this.meshCache.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, make());
      m.incRefCount();
      this.meshCache.set(key, m);
    }
    return m;
  }

  private ensureDepot() {
    if (this.depotBuilt) return;
    this.depotBuilt = true;
    const dp = halloweenRules.depotPlaza;
    const y = this.world.terrain.heightAt(dp.x, dp.z);
    const e = new Entity('DepotPlazaHarvest');
    e.addComponent('render', {
      meshInstances: [new MeshInstance(this.mesh('depotHarvest', depotPlazaHarvestMesh), lowPolyMaterial())],
      castShadows: true,
      receiveShadows: true,
    });
    e.setPosition(dp.x, y, dp.z);
    this.root.addChild(e);
  }

  private ensureHaunted(haunted: HauntedHouse) {
    if (this.hauntedBuilt) return;
    this.hauntedBuilt = true;
    const h = halloweenRules.mountainHomeInn;
    const y = this.world.terrain.heightAt(h.x, h.z);
    const hr = new Entity('HauntedHouse');
    hr.addComponent('render', {
      meshInstances: [new MeshInstance(this.mesh('hauntedHouse', hauntedHouseMesh), lowPolyMaterial())],
      castShadows: true,
      receiveShadows: true,
    });
    hr.setPosition(h.x, y, h.z);
    this.root.addChild(hr);
    this.hauntedRoot = hr;

    const sk = new Entity('GiantSkeleton');
    sk.addComponent('render', {
      meshInstances: [new MeshInstance(this.mesh('giantSkeleton', () => skeletonPropMesh(true)), lowPolyMaterial())],
      castShadows: true,
      receiveShadows: true,
    });
    sk.setPosition(haunted.skeleton.x, this.world.terrain.heightAt(haunted.skeleton.x, haunted.skeleton.z), haunted.skeleton.z);
    sk.enabled = false;
    this.root.addChild(sk);
    this.giantSkeleton = sk;

    const bowl = new Entity('HauntedCandyBowl');
    bowl.addComponent('render', {
      meshInstances: [new MeshInstance(this.mesh('jackOLantern', jackOLanternMesh), lowPolyMaterial())],
      castShadows: false,
      receiveShadows: true,
    });
    bowl.setPosition(haunted.candyBowl.x, this.world.terrain.heightAt(haunted.candyBowl.x, haunted.candyBowl.z) + 0.15, haunted.candyBowl.z);
    bowl.setLocalScale(1.6, 1.3, 1.6);
    this.root.addChild(bowl);
    this.candyBowl = bowl;
  }

  update(
    dt: number,
    time: number,
    active: boolean,
    duskLit: boolean,
    windSway: number,
    camera: { x: number; z: number },
    houses: readonly DecoratedHouse[],
    crowd: readonly TrickOrTreater[],
    haunted: HauntedHouse,
  ) {
    this.root.enabled = active;
    if (!active) return;

    this.ensureDepot();
    this.ensureHaunted(haunted);

    // Update Haunted House interactive props.
    if (this.hauntedRoot) {
      const nearHaunted = Math.hypot(camera.x - haunted.center.x, camera.z - haunted.center.z) < 260;
      this.hauntedRoot.enabled = nearHaunted;
      if (this.giantSkeleton) {
        this.giantSkeleton.enabled = nearHaunted && haunted.skeleton.popped;
        this.giantSkeleton.setEulerAngles(haunted.skeleton.knocked ? 86 : 0, 0, 0);
      }
      if (this.candyBowl) this.candyBowl.enabled = nearHaunted && !haunted.bowlClaimed;
    }

    // Stream decorated house props within 150 m of camera.
    const range = 150;
    const seenHouses = new Set<number>();
    for (const h of houses) {
      if (Math.hypot(h.door.x - camera.x, h.door.z - camera.z) > range) continue;
      seenHouses.add(h.id);
      let entry = this.houseProps.get(h.id);
      if (!entry) {
        entry = this.buildHouseProps(h);
        this.houseProps.set(h.id, entry);
      }
      entry.root.enabled = !h.smashed;
      if (entry.glow) entry.glow.enabled = duskLit && !h.smashed;
      if (entry.inflatable && !h.smashed) {
        const sway = Math.sin(time * 2.1 + h.id) * (4 + windSway * 16);
        entry.inflatable.setEulerAngles(sway * 0.5, (h.door.yaw * 180) / Math.PI, sway);
      }
    }
    for (const [id, entry] of this.houseProps) {
      if (!seenHouses.has(id)) {
        entry.root.destroy();
        this.houseProps.delete(id);
      }
    }

    // Update pooled trick-or-treater actors.
    const seenPeople = new Set<number>();
    for (const a of crowd) {
      seenPeople.add(a.id);
      let actor = this.people.get(a.id);
      if (!actor) {
        actor = new PersonActor(this.app, a.poolKey, personModelFor(a.poolKey, trickOrTreaterLook(a)));
        actor.root.reparent(this.root);
        this.people.set(a.id, actor);
      }
      actor.visible = true;
      actor.apply(
        actor.animator.update(dt, {
          forward: a.speed,
          side: 0,
          airborne: false,
          vy: 0,
          swimming: false,
          height: a.parent ? 1.72 : 1.3,
          yaw: a.yaw,
        }),
      );
      actor.stand(a.x, a.y, a.z, a.yaw);
    }
    for (const [id, actor] of this.people) {
      if (!seenPeople.has(id)) {
        actor.root.destroy();
        this.people.delete(id);
      }
    }
  }

  private buildHouseProps(h: DecoratedHouse) {
    const root = new Entity(`HalloweenHouse-${h.id}`);
    let inflatable: Entity | undefined;
    let glow: Entity | undefined;

    if (h.decorations.includes('pumpkins')) {
      const p = new Entity('JackOLantern');
      p.addComponent('render', {
        meshInstances: [new MeshInstance(this.mesh('jackOLantern', jackOLanternMesh), lowPolyMaterial())],
        castShadows: false,
        receiveShadows: true,
      });
      p.setPosition(h.door.x, h.door.y, h.door.z);
      p.setEulerAngles(0, (h.door.yaw * 180) / Math.PI, 0);
      root.addChild(p);

      glow = new Entity('CandleGlow');
      glow.addComponent('render', {
        meshInstances: [new MeshInstance(this.mesh('candleGlow', candleGlowMesh), glowMaterial())],
        castShadows: false,
        receiveShadows: false,
      });
      glow.setPosition(h.door.x, h.door.y, h.door.z);
      glow.setEulerAngles(0, (h.door.yaw * 180) / Math.PI, 0);
      root.addChild(glow);
    }

    if (h.inflatable) {
      inflatable = new Entity(`Inflatable-${h.inflatable}`);
      inflatable.addComponent('render', {
        meshInstances: [new MeshInstance(this.mesh(`inflatable-${h.inflatable}`, () => inflatableMesh(h.inflatable!)), lowPolyMaterial())],
        castShadows: false,
        receiveShadows: true,
      });
      inflatable.setPosition(h.yard.x, h.yard.y, h.yard.z);
      root.addChild(inflatable);
    }

    if (h.decorations.includes('skeleton')) {
      const sk = new Entity('YardSkeleton');
      sk.addComponent('render', {
        meshInstances: [new MeshInstance(this.mesh('yardSkeleton', () => skeletonPropMesh(false)), lowPolyMaterial())],
        castShadows: false,
        receiveShadows: true,
      });
      sk.setPosition(h.door.x + 1.1, h.door.y, h.door.z + 0.4);
      root.addChild(sk);
    }

    if (h.decorations.includes('gravestones')) {
      const gr = new Entity('Gravestones');
      gr.addComponent('render', {
        meshInstances: [new MeshInstance(this.mesh('gravestones', gravestoneMesh), lowPolyMaterial())],
        castShadows: false,
        receiveShadows: true,
      });
      gr.setPosition(h.yard.x - 1.2, h.yard.y, h.yard.z - 0.8);
      root.addChild(gr);
    }

    this.root.addChild(root);
    return { root, inflatable, glow };
  }
}
