// Mesozoic Mountain's people on screen (specs/45-mesozoic-mountain.md#the-people): the founder
// by the ranger post, Dr. Vance with you on the story, Jamie the hiker and Officer Brooks with
// her rifle. Where they walk and whom she covers is gameplay/park-company.ts.
import { type AppBase, type Entity, Quat } from 'playcanvas';
import type { Gesture, Hold, Pose } from '../gameplay/animation';
import type { Follower } from '../gameplay/park-company';
import { weaponModel } from '../world/models';
import { personModel, randomLook } from '../world/models/people';
import type { PersonLook } from '../world/models/types';
import { cached, PersonActor } from './actors';
import { meshEntity } from './meshes';
import type { Speaker } from '../gameplay/park-script';

/** Each one's look: our own characters. */
function looks(): Record<Speaker, PersonLook> {
  let seed = 1965;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const base = () => ({ ...randomLook(random), camo: 'none' as const, belt: undefined, glasses: 'none' as const, beard: 'none' as const, senior: false, bag: 'none' as const, bottom: 'pants' as const });
  return {
    // A mustard blazer, white hair and a mustache.
    founder: { ...base(), skin: 0xe0b090, hair: 0xe8e6e1, shirt: 0xf3ecd8, jacket: 0xd9a21e, pants: 0x5b4a3a, shoes: 0x4a2c1a, height: 1.68, build: 0.75, hairStyle: 'short', beard: 'mustache', glasses: 'round', top: 'jacket', senior: true },
    // A green field jacket and square glasses.
    scientist: { ...base(), skin: 0x9c6b48, hair: 0x241a14, shirt: 0xd8cfb4, jacket: 0x4f6638, pants: 0xb39b72, shoes: 0x6a4a2c, height: 1.76, build: 0.3, hairStyle: 'curly', glasses: 'square', top: 'jacket' },
    // Trail orange, a beanie and a backpack.
    hiker: { ...base(), shirt: 0xe07b2c, pants: 0x41536b, height: 1.65, build: 0.35, hairStyle: 'beanie', cap: 0x2f5f9e, top: 'hoodie', bag: 'backpack' },
    // The park's khaki with its red cap.
    officer: { ...base(), shirt: 0xa89466, pants: 0x3d3f30, shoes: 0x1a1a18, height: 1.72, build: 0.45, hairStyle: 'cap', cap: 0x9e3b32, top: 'long' },
  };
}

export class ParkPeople {
  private readonly actors = new Map<Speaker, { actor: PersonActor; height: number }>();
  private rifle: Entity | null = null;

  constructor(private readonly app: AppBase) {
    for (const [who, look] of Object.entries(looks()) as [Speaker, PersonLook][]) this.actors.set(who, { actor: new PersonActor(app, `park-${who}`, personModel(look)), height: look.height });
  }

  hide(who: Speaker) {
    this.actors.get(who)!.actor.visible = false;
  }

  /** Draws `who` standing or walking at `p`; `aim` holds the officer's rifle up at that pitch, kicking with `recoil`. */
  draw(who: Speaker, dt: number, p: Follower & { y: number }, gesture?: Gesture, aim?: { pitch: number; recoil: number }) {
    const { actor, height } = this.actors.get(who)!;
    actor.visible = true;
    const hold: Hold | undefined = aim ? { weapon: 'rifle', pitch: aim.pitch, swing: -1, recoil: aim.recoil, aim: true } : undefined;
    const pose = actor.animator.update(dt, { forward: p.speed, side: 0, airborne: false, vy: 0, swimming: false, height, yaw: p.yaw, gesture: hold ? undefined : gesture, hold });
    if (who === 'officer') this.holdRifle(actor, hold ? pose.prop : undefined);
    actor.apply(pose);
    actor.stand(p.x, p.y, p.z, p.yaw);
  }

  private holdRifle(actor: PersonActor, prop: Pose['prop'] | undefined) {
    if (prop && !this.rifle) {
      this.rifle = meshEntity(this.app.graphicsDevice, 'Tranquilizer rifle', cached(this.app, 'weapon:rifle', () => weaponModel('rifle')));
      actor.part('rightForearm').addChild(this.rifle);
    }
    if (!this.rifle) return;
    this.rifle.enabled = !!prop;
    if (!prop) return;
    this.rifle.setLocalPosition(prop.position.x, prop.position.y, prop.position.z);
    this.rifle.setLocalRotation(new Quat(prop.rotation.x, prop.rotation.y, prop.rotation.z, prop.rotation.w));
  }
}
