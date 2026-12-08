// Draws the haunted house at Mountain Home Inn (specs/52-autumn.md#r5--the-haunted-house): the shell
// from afar with its boarded windows flickering, the rooms and their candles close by, colored
// lights and a raised ambient inside, mist at the front door, and the scares: the portraits' eyes,
// the slamming door, the witch at her cauldron, the ghost through the library wall, the strobe on
// the cellar stair and the giant skeleton, which falls as a rag doll.
import { type AppBase, BLEND_NORMAL, Color, CULLFACE_NONE, Entity, StandardMaterial } from 'playcanvas';
import type { QualityLevel } from '../settings';
import type { MillValley } from '../world/map';
import type { PersonLook } from '../world/models';
import { hauntedCandyBowl, hauntedDoorLeaf, hauntedGhost, hauntedHouseModel, hauntedMistPuff, hauntedPortraitEyes } from '../world/models/haunted';
import { hauntedPlan, type HauntedHouse } from '../gameplay/haunted-house';
import { dollPose } from '../gameplay/ragdoll';
import { meshEntity } from './meshes';
import { PersonActor } from './actors';
import { personModelFor } from './person-models';

/** How far away the shell is drawn, and the inside, its lights and figures. */
const ranges = { shell: 3000, inside: 90, lights: 45 };

const witchLook: PersonLook = {
  skin: 0x86a870,
  hair: 0x1a1a1e,
  hairStyle: 'long',
  shirt: 0x2a1a34,
  pants: 0x1e1626,
  shoes: 0x141014,
  height: 1.72,
  build: 0.42,
  bottom: 'skirt',
  costume: 'witch',
};
const skeletonLook: PersonLook = {
  skin: 0xe8e2d2,
  hair: 0xe8e2d2,
  hairStyle: 'bald',
  shirt: 0x18181c,
  pants: 0x1a1a1e,
  shoes: 0xd8d2c2,
  height: 1.6,
  build: 0.3,
  costume: 'skeleton',
};

/** An unlit material taking its color from the vertices, see-through by `opacity`. */
function ghostly(opacity: number) {
  const m = new StandardMaterial();
  m.diffuse = new Color(0, 0, 0);
  m.emissiveVertexColor = true;
  m.vertexColorGamma = true;
  m.emissive = new Color(1, 1, 1);
  m.useLighting = false;
  m.opacity = opacity;
  m.blendType = BLEND_NORMAL;
  m.depthWrite = false;
  m.cull = CULLFACE_NONE;
  m.update();
  return m;
}

/** Glowing vertex colors whose brightness the renderer flickers. */
function flickering() {
  const m = new StandardMaterial();
  m.diffuse = new Color(0, 0, 0);
  m.emissiveVertexColor = true;
  m.vertexColorGamma = true;
  m.emissive = new Color(1, 1, 1);
  m.useLighting = false;
  m.update();
  return m;
}

export class HauntedRenderer {
  private readonly root = new Entity('HauntedHouse');
  private built = false;
  private shell: Entity | null = null;
  private shellGlow: Entity | null = null;
  private inside: Entity | null = null;
  private insideGlow: Entity | null = null;
  private readonly windowGlow = flickering();
  private readonly candleGlow = flickering();
  private readonly eyesGlow = flickering();
  private readonly ghostMaterial = ghostly(0.6);
  private readonly mistMaterial = ghostly(0.12);
  private lights: { entity: Entity; base: number }[] = [];
  private strobe: Entity | null = null;
  private eyes: Entity | null = null;
  private door: Entity | null = null;
  private ghost: Entity | null = null;
  private bowl: Entity | null = null;
  private mist: Entity[] = [];
  private witch: PersonActor | null = null;
  private skeleton: PersonActor | null = null;
  /** The ambient light the sky set, while it's raised inside. */
  private ambient: { base: Color; raised: Color } | null = null;
  private readonly origin: { x: number; z: number };

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly house: HauntedHouse,
  ) {
    app.root.addChild(this.root);
    this.root.enabled = false;
    const inn = house.inn;
    this.origin = inn ? { x: Math.round((inn.minX + inn.maxX) / 2), z: Math.round((inn.minZ + inn.maxZ) / 2) } : { x: 0, z: 0 };
  }

  private build() {
    this.built = true;
    if (!this.house.inn) return;
    const device = this.app.graphicsDevice;
    const model = hauntedHouseModel(this.house, (x, z) => this.world.terrain.heightAt(x, z), this.origin);
    const place = (e: Entity) => {
      e.setPosition(this.origin.x, 0, this.origin.z);
      this.root.addChild(e);
      return e;
    };
    this.shell = place(meshEntity(device, 'Haunted shell', model.shell, { letGo: true }));
    this.shellGlow = place(meshEntity(device, 'Haunted windows', model.shellGlow, { material: this.windowGlow, castShadows: false, receiveShadows: false, letGo: true }));
    this.inside = place(meshEntity(device, 'Haunted rooms', model.inside, { castShadows: false, letGo: true }));
    this.insideGlow = place(meshEntity(device, 'Haunted candles', model.insideGlow, { material: this.candleGlow, castShadows: false, receiveShadows: false, letGo: true }));
    const P = hauntedPlan;
    const U = P.upper,
      D = P.lower;
    // Colored lights, room by room: warm candles, the cauldron's green, cold library light, the crypt's violet.
    const light = (x: number, y: number, z: number, color: [number, number, number], intensity: number, range: number) => {
      const e = new Entity('Haunted light');
      e.addComponent('light', { type: 'omni', color: new Color(...color), intensity, range, castShadows: false });
      e.setPosition(x, y, z);
      this.root.addChild(e);
      this.lights.push({ entity: e, base: intensity });
      return e;
    };
    light(-2539.4, U + 2.4, -400.5, [1, 0.62, 0.32], 1.6, 9);
    light(-2533.4, U + 2.3, -407.2, [1, 0.7, 0.4], 1.2, 8);
    light(-2530.2, U + 1.3, -398.6, [0.35, 1, 0.3], 2.2, 4.6);
    light(-2532.6, U + 1.8, -401.4, [1, 0.66, 0.36], 1.0, 6);
    light(-2530.5, U + 2.4, -392.6, [0.55, 0.68, 1], 1.4, 9);
    light(-2522.6, D + 3.0, -409, [0.75, 0.45, 1], 1.8, 11);
    light(-2520.6, D + 3.0, -402, [0.75, 0.45, 1], 1.2, 8);
    this.strobe = light(-2525.5, (U + D) / 2 + 2.6, -402, [1, 1, 1], 0, 10);
    // The bare bulb that strobes.
    this.eyes = meshEntity(device, 'Haunted eyes', hauntedPortraitEyes(), { material: this.eyesGlow, castShadows: false, receiveShadows: false });
    this.root.addChild(this.eyes);
    // The slamming door: at the hall's east end, open into the hall until it slams.
    this.door = meshEntity(device, 'Haunted door', hauntedDoorLeaf(), { castShadows: false });
    this.door.setPosition(-2528.8 - P.wallHalf - 0.04, U, -408.25);
    this.root.addChild(this.door);
    this.ghost = meshEntity(device, 'Haunted ghost', hauntedGhost(), { material: this.ghostMaterial, castShadows: false, receiveShadows: false });
    this.root.addChild(this.ghost);
    this.bowl = meshEntity(device, 'Haunted candy bowl', hauntedCandyBowl(), { castShadows: false });
    this.bowl.setPosition(this.house.candyBowl.x, this.house.candyBowl.y - 0.06, this.house.candyBowl.z);
    this.root.addChild(this.bowl);
    const puff = hauntedMistPuff();
    for (let i = 0; i < 9; i++) {
      const e = meshEntity(device, 'Haunted mist', puff, { material: this.mistMaterial, castShadows: false, receiveShadows: false });
      this.root.addChild(e);
      this.mist.push(e);
    }
    this.witch = new PersonActor(this.app, 'haunted-witch', personModelFor('haunted-witch', witchLook));
    this.witch.root.reparent(this.root);
    this.skeleton = new PersonActor(this.app, 'haunted-skeleton', personModelFor('haunted-skeleton', skeletonLook));
    this.skeleton.root.reparent(this.root);
  }

  update(dt: number, time: number, active: boolean, eye: { x: number; y: number; z: number }, quality: QualityLevel) {
    this.root.enabled = active;
    if (!active) {
      this.restoreAmbient();
      return;
    }
    if (!this.built) this.build();
    const house = this.house;
    if (!house.inn || !this.shell) return;
    const P = hauntedPlan;
    const d = Math.hypot(eye.x - this.origin.x, eye.z - this.origin.z);
    const near = d < ranges.inside;
    this.shell.enabled = d < ranges.shell;
    this.shellGlow!.enabled = d < ranges.shell;
    this.inside!.enabled = near;
    this.insideGlow!.enabled = near;
    // Candles and windows flicker.
    const flick = 0.82 + 0.1 * Math.sin(time * 11.3) + 0.06 * Math.sin(time * 23.1 + 1.3) + 0.04 * Math.sin(time * 3.7);
    this.windowGlow.emissiveIntensity = flick;
    this.windowGlow.update();
    this.candleGlow.emissiveIntensity = 0.9 + 0.1 * Math.sin(time * 17.9);
    this.candleGlow.update();
    const lit = near && d < ranges.lights && quality !== 'low';
    for (const l of this.lights) {
      l.entity.enabled = lit;
      if (l.entity !== this.strobe) l.entity.light!.intensity = l.base * (0.9 + 0.1 * Math.sin(time * 9.7 + l.base * 5));
    }
    const since = (id: number) => {
      const s = house.scares.find((q) => q.id === id);
      return s?.firedAt == null ? Infinity : time - s.firedAt;
    };

    // The portraits' eyes glow as the organ starts, blinking out after a few seconds.
    const organ = since(1);
    this.eyes!.enabled = near && organ < 6 && Math.sin(organ * 9) > -0.6;
    this.eyesGlow.emissiveIntensity = organ < 6 ? 1.4 - organ * 0.15 : 0;
    this.eyesGlow.update();
    // The hall's door stands open until it slams (with a bounce).
    const slam = since(2);
    const open = slam === Infinity ? 1 : slam < 0.22 ? 1 - slam / 0.22 : slam < 0.5 ? Math.abs(Math.sin(((slam - 0.22) / 0.28) * Math.PI)) * 0.06 : 0;
    this.door!.enabled = near;
    this.door!.setEulerAngles(0, -90 - 80 * open, 0);
    // The witch rises behind her cauldron, cackles, and sinks away.
    const witch = since(3);
    const witchOn = near && witch < 7;
    this.witch!.visible = witchOn;
    if (witchOn) {
      const rise = Math.min(1, witch / 0.5) * Math.min(1, (7 - witch) / 0.8);
      const w = P.witch;
      const yaw = Math.atan2(3.4, 3.1);
      this.witch!.apply(this.witch!.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: witchLook.height, yaw, gesture: witch < 3.5 ? 'handsUp' : undefined }));
      this.witch!.stand(w.x, P.upper - 1.2 * (1 - rise), w.z, yaw);
    }
    // The ghost slides out through the library wall, across the room, and fades.
    const ghost = since(4);
    const ghostOn = near && ghost < 3.6;
    this.ghost!.enabled = ghostOn;
    if (ghostOn) {
      const g = P.ghost;
      const t = Math.min(1, ghost / 3.2);
      const x = g.from.x + (g.to.x - g.from.x) * t,
        z = g.from.z + (g.to.z - g.from.z) * t;
      this.ghost!.setPosition(x, P.upper + 0.5 + Math.sin(ghost * 4) * 0.12, z);
      this.ghost!.setEulerAngles(Math.sin(ghost * 3) * 4, (Math.atan2(-(g.to.x - g.from.x), -(g.to.z - g.from.z)) * 180) / Math.PI, 0);
      this.ghostMaterial.opacity = 0.7 * Math.min(1, ghost / 0.4) * Math.min(1, (3.6 - ghost) / 1);
      this.ghostMaterial.update();
    }
    // The strobe on the cellar stair.
    const strobe = since(5);
    if (this.strobe) {
      const on = strobe < 2.8 && Math.floor(strobe * 12) % 2 === 0;
      this.strobe.light!.intensity = on ? 6 : 0;
      this.strobe.enabled = near && on && quality !== 'low';
    }
    // The skeleton: out of its coffin with a lunge, then a rag doll once knocked over.
    const sk = house.skeleton;
    const skel = this.skeleton!;
    skel.visible = near && sk.popped;
    if (near && sk.popped) {
      const scale = sk.height / skeletonLook.height;
      skel.root.setLocalScale(scale, scale, scale);
      if (sk.doll) {
        skel.apply(skel.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: sk.height, ragdoll: dollPose(sk.doll) }));
        skel.doll(sk.doll, scale);
      } else {
        const t = Math.min(1, (time - sk.poppedAt) / 0.35);
        const out = 1 - (1 - t) * (1 - t);
        skel.apply(skel.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: sk.height, yaw: sk.yaw, monster: 'zombie' }));
        skel.stand(sk.x, sk.y, sk.z - 0.7 * (1 - out), sk.yaw);
      }
    }
    this.bowl!.enabled = near && !house.bowlClaimed;
    // Mist spills from the front door over the porch and down to the road.
    for (let i = 0; i < this.mist.length; i++) {
      const e = this.mist[i];
      e.enabled = d < 120;
      const k = (time * 0.12 + i / this.mist.length) % 1;
      const side = ((i * 37) % 10) / 10 - 0.5;
      const s = 0.5 + k * 1.3;
      e.setPosition(P.frontDoor.x - 0.4 - k * 4.2, P.upper - 0.1 - k * 0.35, P.frontDoor.z + side * (1.2 + k * 3));
      e.setLocalScale(s, 0.6 + k * 0.5, s);
    }
    // Inside, the ambient light is raised to a dim level so no room is black.
    const inside = house.inside(eye.x, eye.z) && eye.y < P.upper + P.upperEaves;
    if (inside) this.raiseAmbient();
    else this.restoreAmbient();
  }

  private raiseAmbient() {
    const scene = this.app.scene;
    const now = scene.ambientLight;
    // The sky sets the ambient a few times a second: take its value whenever it isn't ours.
    if (!this.ambient || !now.equals(this.ambient.raised)) {
      const base = now.clone();
      const raised = new Color(Math.max(base.r, 0.3), Math.max(base.g, 0.26), Math.max(base.b, 0.3));
      this.ambient = { base, raised };
    }
    scene.ambientLight = this.ambient.raised;
  }

  private restoreAmbient() {
    if (!this.ambient) return;
    if (this.app.scene.ambientLight.equals(this.ambient.raised)) this.app.scene.ambientLight = this.ambient.base;
    this.ambient = null;
  }
}
