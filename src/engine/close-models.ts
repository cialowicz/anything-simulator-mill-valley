/** Normalise apparent size to the usual 60° camera. Bound zoom to keep the working set local. */
export function closeScale(fov: number) {
  return Math.min(2, Math.tan(Math.PI / 6) / Math.tan(fov * Math.PI / 360));
}

export function closeEnough(scale: number, distance: number, size: number, active: boolean) {
  return scale > 0 && distance < scale * size * (active ? 10 : 8);
}

/** Select before posing. Retain two small buffers and give incumbents a slight advantage
 * so neighbouring actors don't trade detail on every step. */
export class CloseGroup<Id> {
  private selected: Id[] = [];
  private previous: Id[] = [];
  private readonly scores: number[] = [];
  private scale = 0;
  constructor(private readonly limit: number) {}

  begin(scale: number) {
    this.scale = scale;
    const reuse = this.previous;
    this.previous = this.selected;
    this.selected = reuse;
    reuse.length = this.scores.length = 0;
  }

  offer(id: Id, distance: number, size: number) {
    const keep = this.previous.includes(id);
    if (!closeEnough(this.scale, distance, size, keep)) return;
    const score = distance / size * (keep ? 0.9 : 1);
    let i = this.scores.length;
    while (i && score < this.scores[i - 1]) i--;
    if (i >= this.limit) return;
    for (let j = Math.min(this.scores.length, this.limit - 1); j > i; j--) {
      this.selected[j] = this.selected[j - 1];
      this.scores[j] = this.scores[j - 1];
    }
    this.selected[i] = id;
    this.scores[i] = score;
  }

  has(id: Id) { return this.selected.includes(id); }
}

/**
 * Which detailed models to keep once built (specs/35-graphics.md#memory): those in use, and the
 * last `limit` that were. `drop` lets one go, or says it can't yet, and is asked again later.
 */
export class KeptModels {
  private readonly users = new Map<string, number>();
  /** Those nobody uses, the one left longest ago first. */
  private readonly left: string[] = [];
  constructor(private readonly limit: number, private readonly drop: (key: string) => boolean) {}

  use(key: string) {
    this.users.set(key, (this.users.get(key) ?? 0) + 1);
    const i = this.left.indexOf(key);
    if (i >= 0) this.left.splice(i, 1);
  }

  leave(key: string) {
    const users = this.users.get(key)! - 1;
    if (users) {
      this.users.set(key, users);
      return;
    }
    this.users.delete(key);
    this.left.push(key);
    for (let i = 0; this.left.length > this.limit && i < this.left.length; ) {
      if (this.drop(this.left[i])) this.left.splice(i, 1);
      else i++;
    }
  }
}

type Position = { x: number; y?: number; z: number };

/** Use altitude for visual detail even though simulation visibility uses map distance. */
export function cameraDistance(camera: Position, at: Position) {
  return Math.hypot(camera.x - at.x, camera.y === undefined || at.y === undefined ? 0 : camera.y - at.y, camera.z - at.z);
}

/** One reusable world-to-local height sampler per animated animal. */
export class FootGround {
  private x = 0;
  private y = 0;
  private z = 0;
  private c = 0;
  private s = 0;
  private weight = 0;
  private height!: (x: number, z: number) => number;

  private sample = (u: number, v: number) =>
    this.weight * (this.height(this.x + u * this.c + v * this.s, this.z + v * this.c - u * this.s) - this.y);

  at(height: (x: number, z: number) => number, x: number, y: number, z: number, yaw: number, blend: number, scale = 1) {
    this.height = height;
    this.x = x;
    this.y = y;
    this.z = z;
    this.c = Math.cos(yaw) * scale;
    this.s = Math.sin(yaw) * scale;
    this.weight = blend / scale;
    return this.sample;
  }
}
