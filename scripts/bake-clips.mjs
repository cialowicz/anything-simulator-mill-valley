// Bakes humanoid animation clips onto the game's jointed people.
//
//   node scripts/bake-clips.mjs <UAL1.glb> <UAL2.glb> [--inspect]
//
// Sources: Quaternius' Universal Animation Library 1 and 2, Standard editions (CC0), from
// https://opengameart.org/content/universal-animation-library and
// https://opengameart.org/content/universal-animation-library-2: the Godot
// "AnimationLibrary_Godot_Standard.glb" and the "Unreal-Godot/UAL2_Standard.glb".
//
// Writes src/gameplay/clips.json: for each clip its duration, whether it loops, and frames
// at 30 per second of [hip height change (as a share of standing hip height), then each
// joint's Euler degrees in ik.ts' joint order]. Locomotion cycles also record the phase where
// the left foot is farthest forward, so cycles blend in step.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { animations, readGlb } from './glb.mjs';
import { add, dot, jointOrder, length, nearestAngles, normalize, poseAngles, scale, sub } from './retarget.mjs';

const fps = 30;

/** Our clip names, each from one pack's clip. */
const wanted = {
  idle: [0, 'Idle_Loop'],
  talk: [0, 'Idle_Talking_Loop'],
  foldArms: [1, 'Idle_FoldArms_Loop'],
  phone: [1, 'Idle_TalkingPhone_Loop'],
  yes: [1, 'Yes'],
  no: [1, 'Idle_No_Loop'],
  walk: [0, 'Walk_Loop'],
  jog: [0, 'Jog_Fwd_Loop'],
  sprint: [0, 'Sprint_Loop'],
  jumpStart: [0, 'Jump_Start'],
  jumpLoop: [0, 'Jump_Loop'],
  jumpLand: [0, 'Jump_Land'],
  swim: [0, 'Swim_Fwd_Loop'],
  swimIdle: [0, 'Swim_Idle_Loop'],
  sit: [0, 'Sitting_Idle_Loop'],
  sitDown: [0, 'Sitting_Enter'],
  standUp: [0, 'Sitting_Exit'],
  hit: [0, 'Hit_Chest'],
  getUp: [1, 'LayToIdle'],
  zombieWalk: [1, 'Zombie_Walk_Fwd_Loop'],
  zombieIdle: [1, 'Zombie_Idle_Loop'],
};
const locomotion = ['walk', 'jog', 'sprint', 'zombieWalk'];

/** Bone names in each pack's skeleton. */
const rigs = [
  { hips: 'DEF-hips', neck: 'DEF-neck', head: 'DEF-head', shoulder: 'DEF-upper_arm', elbow: 'DEF-forearm', wrist: 'DEF-hand', hip: 'DEF-thigh', knee: 'DEF-shin', ankle: 'DEF-foot', toe: 'DEF-toe', L: '.L', R: '.R' },
  { hips: 'pelvis', neck: 'neck_01', head: 'Head', shoulder: 'upperarm', elbow: 'lowerarm', wrist: 'hand', hip: 'thigh', knee: 'calf', ankle: 'foot', toe: 'ball', L: '_l', R: '_r' },
];

// ---------------------------------------------------------------------------------------
// Evaluating the glTF scene at a time.

const quatSlerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d = Math.abs(d);
  let wa, wb;
  if (d > 0.9995) [wa, wb] = [1 - t, t];
  else {
    const th = Math.acos(d);
    [wa, wb] = [Math.sin((1 - t) * th) / Math.sin(th), Math.sin(t * th) / Math.sin(th)];
  }
  const q = [0, 1, 2, 3].map((k) => a[k] * wa + b[k] * wb * s);
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
};

function sample(track, t, rotation) {
  const { times, values, size, interpolation } = track;
  const cubic = interpolation === 'CUBICSPLINE';
  const at = (i) => {
    const o = cubic ? (i * 3 + 1) * size : i * size;
    return Array.from(values.subarray(o, o + size));
  };
  if (t <= times[0]) return at(0);
  const last = times.length - 1;
  if (t >= times[last]) return at(last);
  let lo = 0,
    hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  if (interpolation === 'STEP') return at(lo);
  const f = (t - times[lo]) / (times[hi] - times[lo]);
  const a = at(lo),
    b = at(hi);
  return rotation ? quatSlerp(a, b, f) : a.map((v, k) => v + (b[k] - v) * f);
}

/** Column-major 4x4 from translation, rotation (quaternion) and scale. */
function compose(t, q, s) {
  const [x, y, z, w] = q;
  const m = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0], t[1], t[2], 1,
  ];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= s[c];
  return m;
}
function mul(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

/** Global matrices of every node with `anim` at time `t` (or the bind pose with no anim). */
function evaluate(gltf, anim, t) {
  const nodes = gltf.json.nodes;
  const global = new Array(nodes.length);
  const visit = (i, parent) => {
    const n = nodes[i];
    const ch = anim?.channels.get(i) ?? {};
    let local;
    if (n.matrix && !ch.translation && !ch.rotation && !ch.scale) local = n.matrix;
    else
      local = compose(
        ch.translation ? sample(ch.translation, t, false) : (n.translation ?? [0, 0, 0]),
        ch.rotation ? sample(ch.rotation, t, true) : (n.rotation ?? [0, 0, 0, 1]),
        ch.scale ? sample(ch.scale, t, false) : (n.scale ?? [1, 1, 1]),
      );
    global[i] = parent ? mul(parent, local) : local;
    for (const c of n.children ?? []) visit(c, global[i]);
  };
  const scene = gltf.json.scenes[gltf.json.scene ?? 0];
  for (const r of scene.nodes) visit(r, null);
  return global;
}

// ---------------------------------------------------------------------------------------
// Reading a frame's points in our axes.

function reader(gltf, rig) {
  const index = new Map(gltf.json.nodes.map((n, i) => [n.name, i]));
  const id = (name) => {
    const i = index.get(name);
    if (i === undefined) throw new Error('No bone ' + name);
    return i;
  };
  const sides = (base) => ({ left: id(base + rig.L), right: id(base + rig.R) });
  const bones = {
    hips: id(rig.hips),
    neck: id(rig.neck),
    head: id(rig.head),
    shoulder: sides(rig.shoulder),
    elbow: sides(rig.elbow),
    wrist: sides(rig.wrist),
    hip: sides(rig.hip),
    knee: sides(rig.knee),
    ankle: sides(rig.ankle),
    toe: sides(rig.toe),
  };
  const position = (g, i) => [g[i][12], g[i][13], g[i][14]];
  const rotation = (g, i) => [0, 1, 2].map((c) => normalize([g[i][c * 4], g[i][c * 4 + 1], g[i][c * 4 + 2]]));

  // Our axes from the bind pose: right from the left shoulder to the right, up the scene's +y,
  // and back against the way the toes point.
  const bind = evaluate(gltf, null, 0);
  const up = [0, 1, 0];
  const flat = (v) => normalize(sub(v, scale(up, dot(v, up))));
  const right = flat(sub(position(bind, bones.shoulder.right), position(bind, bones.shoulder.left)));
  const forward = flat(
    add(sub(position(bind, bones.toe.left), position(bind, bones.ankle.left)), sub(position(bind, bones.toe.right), position(bind, bones.ankle.right))),
  );
  const back = scale(forward, -1);
  if (Math.abs(dot(right, forward)) > 0.2) throw new Error('Facing and shoulders disagree');
  const ours = (v) => [dot(right, v), dot(up, v), dot(back, v)];
  const frameOf = (g, i) => rotation(g, i).map(ours);

  const points = (g) => {
    const at = (i) => ours(position(g, i));
    const pair = (b) => ({ left: at(b.left), right: at(b.right) });
    const hip = pair(bones.hip);
    return {
      hips: scale(add(hip.left, hip.right), 0.5),
      neck: at(bones.neck),
      head: frameOf(g, bones.head),
      shoulder: pair(bones.shoulder),
      elbow: pair(bones.elbow),
      wrist: pair(bones.wrist),
      hip,
      knee: pair(bones.knee),
      ankle: pair(bones.ankle),
      upperArm: { left: frameOf(g, bones.shoulder.left), right: frameOf(g, bones.shoulder.right) },
      thigh: { left: frameOf(g, bones.hip.left), right: frameOf(g, bones.hip.right) },
    };
  };
  return { points, bind };
}

// ---------------------------------------------------------------------------------------

function bake(files, inspect) {
  const packs = files.map((file) => {
    const gltf = readGlb(readFileSync(file));
    const names = new Set(gltf.json.nodes.map((n) => n.name));
    const rig = rigs.find((r) => names.has(r.hips));
    if (!rig) throw new Error('Unknown skeleton in ' + file);
    const anims = new Map(animations(gltf).map((a) => [a.name, a]));
    const read = reader(gltf, rig);
    // The rest pose: the T-pose clip's first frame.
    const tpose = read.points(evaluate(gltf, anims.get('A_TPose'), 0));
    const torsoRest = (() => {
      const Y = normalize(sub(tpose.neck, tpose.hips));
      const X0 = sub(tpose.shoulder.right, tpose.shoulder.left);
      const X = normalize(sub(X0, scale(Y, dot(X0, Y))));
      const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
      return [X, Y, Z];
    })();
    const rest = { torso: torsoRest, head: tpose.head, hips: tpose.hips[1], hipHeight: tpose.hips[1] - Math.min(tpose.ankle.left[1], tpose.ankle.right[1]) };
    return { gltf, anims, read, rest, file };
  });
  if (inspect)
    for (const p of packs) {
      console.log(p.file.split('/').pop(), 'hip height', p.rest.hipHeight.toFixed(3));
    }

  // Sample every wanted clip's points.
  const sampled = {};
  for (const [name, [pack, source]] of Object.entries(wanted)) {
    const p = packs[pack];
    const anim = p.anims.get(source);
    if (!anim) throw new Error('No clip ' + source);
    const count = Math.max(2, Math.round(anim.duration * fps) + 1);
    const frames = [];
    for (let i = 0; i < count; i++) frames.push(p.read.points(evaluate(p.gltf, anim, Math.min(anim.duration, i / fps))));
    sampled[name] = { pack, frames, duration: anim.duration };
  }

  // Calibrate each pack's straight-limb twist axes on frames where the limb is clearly bent.
  const twists = packs.map((p, k) => {
    const sums = { leftArm: [0, 0, 0], rightArm: [0, 0, 0], leftLeg: [0, 0, 0], rightLeg: [0, 0, 0] };
    for (const s of Object.values(sampled))
      if (s.pack === k)
        for (const f of s.frames) {
          const { measured } = poseAngles(f, p.rest, null);
          for (const key of Object.keys(sums)) if (measured[key]) sums[key] = add(sums[key], measured[key]);
        }
    const out = {};
    for (const [key, v] of Object.entries(sums)) out[key] = length(v) > 0 ? normalize(v) : [1, 0, 0];
    if (inspect) console.log('twists', k, JSON.stringify(out, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
    return out;
  });

  const clips = {};
  for (const [name, s] of Object.entries(sampled)) {
    const p = packs[s.pack];
    let previous = null;
    const frames = s.frames.map((f) => {
      const { angles } = poseAngles(f, p.rest, twists[s.pack]);
      const row = jointOrder.map((j, i) => (previous ? nearestAngles(angles[j], previous[i]) : angles[j]));
      previous = row;
      const bob = (f.hips[1] - p.rest.hips) / p.rest.hipHeight;
      return [+bob.toFixed(4), ...row.flat().map((v) => Math.round(v * 10) / 10)];
    });
    const clip = { duration: +s.duration.toFixed(3), loop: /Loop/.test(wanted[name][1]), frames };
    if (locomotion.includes(name)) {
      // Where the left foot is farthest forward of the hips.
      let front = Infinity,
        frontAt = 0;
      s.frames.forEach((f, i) => {
        const z = f.ankle.left[2] - f.hips[2];
        if (z < front) [front, frontAt] = [z, i];
      });
      clip.phase = +(frontAt / (s.frames.length - 1)).toFixed(3);
    }
    clips[name] = clip;
    if (inspect) {
      const range = (j, k) => {
        const v = frames.map((r) => r[1 + j * 3 + k]);
        return `${Math.min(...v).toFixed(0)}..${Math.max(...v).toFixed(0)}`;
      };
      console.log(
        name.padEnd(11),
        `${clip.duration}s`,
        clip.phase !== undefined ? `phase ${clip.phase}` : '',
        'bob',
        `${Math.min(...frames.map((r) => r[0])).toFixed(2)}..${Math.max(...frames.map((r) => r[0])).toFixed(2)}`,
        '| torso x',
        range(0, 0),
        'y',
        range(0, 1),
        '| lThigh x',
        range(6, 0),
        'lShin',
        range(7, 0),
        '| lUArm x',
        range(2, 0),
        'z',
        range(2, 2),
        'lFore',
        range(3, 0),
      );
    }
  }
  return { fps, joints: jointOrder, clips };
}

export { evaluate, reader, rigs };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const inspect = args.includes('--inspect');
  const files = args.filter((a) => !a.startsWith('--'));
  if (files.length !== 2) {
    console.error('Usage: node scripts/bake-clips.mjs <UAL1.glb> <UAL2.glb> [--inspect]');
    process.exit(1);
  }
  const out = bake(files, inspect);
  if (!inspect) {
    const path = fileURLToPath(new URL('../src/gameplay/clips.json', import.meta.url));
    writeFileSync(path, JSON.stringify(out) + '\n');
    console.log('Wrote', path, Object.keys(out.clips).length, 'clips');
  }
}
