// People's form (specs/07-low-poly-look.md#people): one skinned shell on the eleven joints
// (with half-turn bones at the shoulders, elbows, hips and knees),
// proportioned from the ANSUR II survey, whose joints stay closed through every pose.
import { describe, expect, it } from 'vitest';
import { Animator, clipPose, clipLength, type ClipName, type Motion, type Pose } from '../../src/gameplay/animation';
import clipData from '../../src/gameplay/clips.json';
import { heroIds } from '../../src/gameplay/heroes';
import { bodyRig, joints, type Joint } from '../../src/gameplay/ik';
import { bindPerson, posedShell, restOrigins } from '../../src/gameplay/skinning';
import type { Vec3 } from '../../src/world/lowpoly';
import { heroLook, monsterLook, personModel, randomLook, type PersonLook, type PersonModel } from '../../src/world/models';
import { halfJoints, personJoints, skinBoneCount } from '../../src/world/models/types';

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = seeded(7);
const adult: PersonLook = { ...heroLook, height: 1.75, build: 0.5 };
const child: PersonLook = { ...randomLook(random, true), height: 1.3 };
const looks: [string, PersonLook][] = [
  ['adult', adult],
  ['child', child],
  ['broad senior in a skirt', { ...adult, build: 1, senior: true, bottom: 'skirt', top: 'jacket' }],
  ['tank top and shorts', { ...adult, top: 'tank', bottom: 'shorts', build: 0 }],
  ['firefighter', { ...adult, hairStyle: 'ponytail', top: 'long', uniform: 'fire', glasses: 'sunglasses' }],
  ['loadmaster', { ...adult, hairStyle: 'cap', top: 'long', uniform: 'cargo' }],
  ['zombie', monsterLook('zombie', 1)],
  ['brute', monsterLook('brute', 0)],
  ...heroIds.map((suit): [string, PersonLook] => [suit, { ...heroLook, suit }]),
];

describe("people's form", () => {
  it('skins every shell vertex to one or two of the skin bones, weights summing to 1', () => {
    for (const [name, look] of looks) {
      const { shell } = personModel(look);
      expect(shell.joints.length, name).toBe(shell.mesh.vertexCount * 2);
      expect(shell.weights.length, name).toBe(shell.mesh.vertexCount * 2);
      for (let v = 0; v < shell.mesh.vertexCount; v++) {
        const [a, b] = [shell.joints[v * 2], shell.joints[v * 2 + 1]];
        const [wa, wb] = [shell.weights[v * 2], shell.weights[v * 2 + 1]];
        expect(a >= 0 && a < skinBoneCount && b >= 0 && b < skinBoneCount, name).toBe(true);
        expect(wa >= 0 && wb >= 0 && Math.abs(wa + wb - 1) < 1e-9, name).toBe(true);
      }
      // Every limb, the torso and the chest carry some of it.
      const used = new Set(shell.joints.filter((_, i) => shell.weights[i] > 0));
      for (const j of joints) if (j !== 'head') expect(used.has(joints.indexOf(j)), `${name} ${j}`).toBe(true);
    }
  });

  it('is drawn in one mesh within budget, the same every time', () => {
    const busy: PersonLook = { ...adult, hairStyle: 'curly', beard: 'full', glasses: 'round', bag: 'backpack', top: 'hoodie' };
    for (const [name, look] of [...looks, ['busy', busy] as [string, PersonLook]]) {
      const bound = bindPerson(personModel(look));
      expect(bound.mesh.triangleCount, name).toBeLessThanOrEqual(look.suit ? 2200 : 1900);
      expect(bound.joints.length, name).toBe(bound.mesh.vertexCount * 4);
      expect(bound.weights.length, name).toBe(bound.mesh.vertexCount * 4);
      expect([...bound.mesh.positions, ...bound.mesh.normals].every(Number.isFinite), name).toBe(true);
      expect(bindPerson(personModel(look)).mesh.positions).toEqual(bound.mesh.positions);
    }
  });

  it('a firefighter wears a helmet over the hair and bands on the coat and trousers; a loadmaster a headset and an orange vest', () => {
    const plain: PersonLook = { ...adult, hairStyle: 'cap', top: 'long', shoes: 0x1e1a14 };
    const span = (look: PersonLook, part: 'head', axis: number) => {
      const v = personModel(look).parts[part].mesh.positions.filter((_, i) => i % 3 === axis);
      return v.length ? Math.max(...v) - Math.min(...v) : 0;
    };
    const fire: PersonLook = { ...plain, uniform: 'fire' },
      cargo: PersonLook = { ...plain, uniform: 'cargo' };
    // The helmet's brim stands out past the head all round; the headset past the ears alone.
    for (const axis of [0, 2]) expect(span(fire, 'head', axis)).toBeGreaterThan(span({ ...plain, hairStyle: 'bald' }, 'head', axis) * 1.2);
    expect(span(cargo, 'head', 0)).toBeGreaterThan(span(plain, 'head', 0) + 0.03);
    // The silver bands: round the chest, the cuffs and the shins.
    const silver = (look: PersonLook, part: 'chest' | 'leftForearm' | 'leftShin') => {
      const { colors } = personModel(look).parts[part].mesh;
      return colors.some((_, i) => i % 4 === 0 && colors[i] > 200 && colors[i + 1] > 200 && colors[i + 2] > 200);
    };
    for (const part of ['chest', 'leftForearm', 'leftShin'] as const) {
      expect(silver(fire, part), part).toBe(true);
      expect(silver(plain, part), part).toBe(false);
    }
    // And they face out, so they're seen: a shin's band points away from the shin.
    const { colors, normals, positions } = personModel(fire).parts.leftShin.mesh;
    let out = 0;
    for (let v = 0; v < colors.length / 4; v++) if (colors[v * 4] > 200 && colors[v * 4 + 2] > 200) out += Math.sign(normals[v * 3] * positions[v * 3] + normals[v * 3 + 2] * positions[v * 3 + 2]);
    expect(out).toBeGreaterThan(10);
    // The vest's orange is on the body and not the sleeves.
    const orange = (look: PersonLook) => {
      const { colors } = personModel(look).shell.mesh;
      let n = 0;
      for (let i = 0; i < colors.length; i += 4) if (colors[i] > 180 && colors[i + 2] < 90 && colors[i + 1] < 160) n++;
      return n / (colors.length / 4);
    };
    expect(orange(plain)).toBe(0);
    expect(orange(cargo)).toBeGreaterThan(0.1);
    expect(orange(cargo)).toBeLessThan(0.5);
  });

  it('has a real foot: 14–17% of height long, the ankle over its back third', () => {
    for (const [name, look] of looks.slice(0, 4)) {
      const m = personModel(look);
      const shin = m.parts.leftShin;
      const shinL = -Math.min(...shin.mesh.positions.filter((_, i) => i % 3 === 1));
      // The shoe: everything within its height of the sole.
      const zs = shin.mesh.positions.filter((_, i) => i % 3 === 2 && shin.mesh.positions[i - 1] < -shinL + 0.06);
      const toe = Math.min(...zs),
        heel = Math.max(...zs);
      expect((heel - toe) / look.height, name).toBeGreaterThan(0.14);
      expect((heel - toe) / look.height, name).toBeLessThan(0.17);
      // The ankle (the shin's axis, z = 0) is behind the heel's front third.
      expect(heel / (heel - toe), name).toBeGreaterThan(0.12);
      expect(heel / (heel - toe), name).toBeLessThan(1 / 3);
    }
  });

  it('has a 6.5-head adult and a 5.5-head child', () => {
    const head = (look: PersonLook) => {
      const m = personModel({ ...look, hairStyle: 'bald', beard: 'none', glasses: 'none' });
      const neck = restOrigins(m).head.y;
      const chin = neck + Math.min(...m.parts.head.mesh.positions.filter((_, i) => i % 3 === 1));
      return (look.height - chin) / look.height;
    };
    expect(head(adult)).toBeGreaterThan(1 / 7);
    expect(head(adult)).toBeLessThan(1 / 6);
    expect(head(child)).toBeGreaterThan(1 / 6);
    expect(head(child)).toBeLessThan(1 / 5);
  });

  it('slopes the shoulders 15–25° from the neck to the deltoids', () => {
    const m = personModel(adult);
    const { mesh, joints: js, weights } = m.shell;
    const body = new Set(['torso', 'chest', 'head'].map((j) => joints.indexOf(j as Joint)));
    const top = (x: number) => {
      let y = -Infinity;
      for (let v = 0; v < mesh.vertexCount; v++) {
        const main = weights[v * 2] >= 0.5 ? js[v * 2] : js[v * 2 + 1];
        if (!body.has(main) || Math.abs(Math.abs(mesh.positions[v * 3]) - x) > 0.012) continue;
        y = Math.max(y, mesh.positions[v * 3 + 1]);
      }
      return y;
    };
    // Below the neck's top: the trapezius from its root to the shoulder's point.
    const inner = 0.045 * adult.height,
      outer = 0.1 * adult.height;
    const slope = (Math.atan2(top(inner) - top(outer), outer - inner) * 180) / Math.PI;
    expect(slope).toBeGreaterThan(15);
    expect(slope).toBeLessThan(25);
  });
});

// ---- Joints stay closed ----

/** Does the ray from `p` along a fixed skew direction cross the triangles an odd number of times? */
function inside(p: Vec3, tris: Float32Array | number[], start: number, end: number) {
  const d: Vec3 = [0.5773, 0.6123, 0.5401];
  let hits = 0;
  for (let v = start; v < end; v += 3) {
    const a = [tris[v * 3], tris[v * 3 + 1], tris[v * 3 + 2]];
    const e1 = [tris[v * 3 + 3] - a[0], tris[v * 3 + 4] - a[1], tris[v * 3 + 5] - a[2]];
    const e2 = [tris[v * 3 + 6] - a[0], tris[v * 3 + 7] - a[1], tris[v * 3 + 8] - a[2]];
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    if (w < 0 || u + w > 1) continue;
    if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 0) hits++;
  }
  return hits % 2 === 1;
}

/** A ring's area, from its vector area (Newell), so a twisted ring counts what still shows. */
function ringArea(points: Vec3[]) {
  let x = 0,
    y = 0,
    z = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return Math.hypot(x, y, z) / 2;
}

/** What's wrong with a pose: limb roots showing outside the body, and joints pinched below 60%. */
function jointFaults(model: PersonModel, pose: Pose) {
  const { shell } = model;
  const rest = shell.mesh.positions;
  const posed = posedShell(model, pose);
  const at = (p: Float32Array | number[], v: number): Vec3 => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
  const faults: string[] = [];
  for (const root of shell.roots) {
    if (root.inside !== 'body') continue;
    const out = root.ring.filter((v) => !inside(at(posed, v), posed, shell.body[0], shell.body[1]));
    if (out.length) faults.push(`${root.name} root out (${out.length})`);
  }
  for (const ring of shell.rings) {
    const ratio = ringArea(ring.ring.map((v) => at(posed, v))) / ringArea(ring.ring.map((v) => at(rest, v)));
    if (ratio < 0.6) faults.push(`${ring.name} pinched to ${(ratio * 100).toFixed(0)}%`);
  }
  return faults;
}

describe('joints stay closed', () => {
  const bodies: [string, PersonLook][] = [
    ['adult', adult],
    ['child', child],
    ['broad', { ...adult, build: 1 }],
    ['slim', { ...adult, build: 0 }],
  ];
  const clipNames = Object.keys(clipData.clips) as ClipName[];

  it('roots the limbs and the neck inside the body at rest', () => {
    for (const [name, look] of bodies) {
      const m = personModel(look);
      expect(m.shell.roots.length, name).toBe(5);
      expect(jointFaults(m, clipPose('idle', 0)), name).toEqual([]);
      // The neck's top ring is inside the skull, where it stays (both ride the head).
      const neck = m.shell.roots.find((r) => r.inside === 'head')!;
      const head = m.parts.head.mesh.positions;
      const o = restOrigins(m).head;
      const local = (v: number): Vec3 => [m.shell.mesh.positions[v * 3] - o.x, m.shell.mesh.positions[v * 3 + 1] - o.y, m.shell.mesh.positions[v * 3 + 2] - o.z];
      expect(neck.ring.every((v) => inside(local(v), head, 0, m.skull)), name).toBe(true);
    }
  });

  it('through every baked clip', () => {
    for (const [name, look] of bodies) {
      const m = personModel(look);
      for (const clip of clipNames) {
        const steps = 12;
        for (let k = 0; k <= steps; k++) {
          const t = (clipLength(clip) * k) / steps;
          expect(jointFaults(m, clipPose(clip, t)), `${name} ${clip} at ${t.toFixed(2)} s`).toEqual([]);
        }
      }
    }
  });

  it('through the procedural poses: standing, walking, running, swimming and tumbling', () => {
    const motions: [string, Partial<Motion>][] = [
      ['idle', {}],
      ['walk', { forward: 1.4 }],
      ['run', { forward: 5.5 }],
      ['strafe', { side: 2 }],
      ['swim', { swimming: true, forward: 1 }],
      ['flop', { tumble: { mode: 'flop', energy: 1, seed: 3 } }],
      ['tuck', { tumble: { mode: 'tuck', energy: 1, seed: 3 } }],
    ];
    for (const [name, look] of bodies) {
      const m = personModel(look);
      for (const [what, extra] of motions) {
        const animator = new Animator(bodyRig(m), 5);
        const motion: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: look.height, ...extra };
        for (let f = 0; f < 120; f++) {
          const pose = animator.update(1 / 30, motion);
          if (f % 10 === 9) expect(jointFaults(m, pose), `${name} ${what} frame ${f}`).toEqual([]);
        }
      }
    }
  });

  it('catches the pinch a joint would have without its half-turn bone', () => {
    // The same body with each half-turn bone folded back into its joint: a shoulder raised
    // and a hip swung far pinch, as plain two-bone blending does.
    const m = personModel(adult);
    const plain: PersonModel = { ...m, shell: { ...m.shell, joints: m.shell.joints.map((b) => (b < personJoints.length ? b : personJoints.indexOf(halfJoints[b - personJoints.length]))) } };
    const pose = clipPose('idle', 0);
    const raised: Pose = { ...pose, joints: { ...pose.joints, leftUpperArm: [0, 0, -160], leftThigh: [150, 0, 0] } };
    expect(jointFaults(m, raised)).toEqual([]);
    expect(jointFaults(plain, raised).length).toBeGreaterThan(0);
  });
});

it('binds only the two eye surfaces to the blink bone, isolating each brow from glasses and lids', () => {
  const model = personModel({ ...adult, glasses: 'round' });
  const rest = bindPerson(model), live = bindPerson(model, true);
  expect(live.bones).toBe(rest.bones + 3);
  for (const bone of [rest.bones + 1, rest.bones + 2]) {
    expect(live.joints.filter((b, i) => i % 4 === 0 && b === bone)).toHaveLength(9);
  }
  const eyes = live.joints.filter((b, i) => i % 4 === 0 && b === rest.bones);
  expect(eyes.length).toBe(2 * (8 + 4 + 1) * 3);
  expect(live.mesh.positions).toEqual(rest.mesh.positions);
  for (const id of heroIds) expect(bindPerson(personModel({ ...adult, suit: id }), true).bones).toBe(rest.bones);
});

it('blinks briefly, independently and at the same instant across frame rates', () => {
  const sample = (seed: number, ticks: number) => {
    const actor = new Animator(undefined, seed);
    const values: number[] = [];
    for (let i = 0; i < 480; i++) {
      for (let j = 0; j < ticks; j++) actor.update(1 / (60 * ticks), { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75 });
      values.push(actor.blink);
    }
    return values;
  };
  const a = sample(1, 1), b = sample(1, 2);
  expect(Math.max(...a)).toBeGreaterThan(0.93);
  expect(a.filter(x => x > 0).length).toBeLessThan(45);
  expect(Math.max(...a.map((x, i) => Math.abs(x - b[i])))).toBeLessThan(0.001);
  expect(a).not.toEqual(sample(2, 1));
});

it('lifts one brow more in conversation, both in surprise and relaxes without a pop', () => {
  const actor = new Animator(undefined, 4);
  const step = (gesture?: Motion['gesture']) => {
    actor.update(1 / 60, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.8, gesture });
    return [actor.browLeft, actor.browRight];
  };
  let difference = 0;
  for (let i = 0; i < 120; i++) {
    const [a, b] = step('talk');
    difference = Math.max(difference, Math.abs(a - b));
  }
  expect(difference).toBeGreaterThan(0.25);
  for (let i = 0; i < 40; i++) step('handsUp');
  expect(Math.min(...step())).toBeGreaterThan(0.65);
  for (let i = 0; i < 60; i++) step();
  expect(Math.max(...step())).toBeLessThan(0.01);
});
