// Small immutable-style vector and quaternion types for the physics code.
// World axes: +x east, +y up, +z south. Body axes: +x right, +y up, -z forward.
export class V3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}
  static readonly zero = Object.freeze(new V3());
  static readonly up = Object.freeze(new V3(0, 1, 0));
  clone() {
    return new V3(this.x, this.y, this.z);
  }
  add(v: V3) {
    return new V3(this.x + v.x, this.y + v.y, this.z + v.z);
  }
  sub(v: V3) {
    return new V3(this.x - v.x, this.y - v.y, this.z - v.z);
  }
  scale(s: number) {
    return new V3(this.x * s, this.y * s, this.z * s);
  }
  addScaled(v: V3, s: number) {
    return new V3(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s);
  }
  dot(v: V3) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }
  cross(v: V3) {
    return new V3(
      this.y * v.z - this.z * v.y,
      this.z * v.x - this.x * v.z,
      this.x * v.y - this.y * v.x,
    );
  }
  length() {
    return Math.hypot(this.x, this.y, this.z);
  }
  normalize() {
    const l = this.length();
    return l > 1e-12 ? this.scale(1 / l) : new V3();
  }
  /** Removes the component along unit vector `n`. */
  reject(n: V3) {
    return this.addScaled(n, -this.dot(n));
  }
}

export class Quat {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public w = 1,
  ) {}
  static axisAngle(axis: V3, angle: number) {
    const s = Math.sin(angle / 2);
    const a = axis.normalize();
    return new Quat(a.x * s, a.y * s, a.z * s, Math.cos(angle / 2));
  }
  /** Heading about +y (positive turns left, toward -x), then pitch, then roll. */
  static fromYawPitchRoll(yaw: number, pitch = 0, roll = 0) {
    return Quat.axisAngle(V3.up, yaw)
      .multiply(Quat.axisAngle(new V3(1, 0, 0), pitch))
      .multiply(Quat.axisAngle(new V3(0, 0, 1), roll));
  }
  /** Rotation whose body up is `up` and whose forward (-z) points along `heading` projected. */
  static fromUpAndYaw(up: V3, yaw: number) {
    const u = up.normalize();
    const forward = new V3(-Math.sin(yaw), 0, -Math.cos(yaw)).reject(u).normalize();
    const right = forward.cross(u).normalize();
    return Quat.fromBasis(right, u, forward.scale(-1));
  }
  /** Rotation from orthonormal body axes (x right, y up, z back) in world space. */
  static fromBasis(x: V3, y: V3, z: V3) {
    const trace = x.x + y.y + z.z;
    let q: Quat;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      q = new Quat((y.z - z.y) * s, (z.x - x.z) * s, (x.y - y.x) * s, 0.25 / s);
    } else if (x.x > y.y && x.x > z.z) {
      const s = 2 * Math.sqrt(1 + x.x - y.y - z.z);
      q = new Quat(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s);
    } else if (y.y > z.z) {
      const s = 2 * Math.sqrt(1 + y.y - x.x - z.z);
      q = new Quat((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s);
    } else {
      const s = 2 * Math.sqrt(1 + z.z - x.x - y.y);
      q = new Quat((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
    }
    return q.normalize();
  }
  clone() {
    return new Quat(this.x, this.y, this.z, this.w);
  }
  multiply(b: Quat) {
    const a = this;
    return new Quat(
      a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    );
  }
  conjugate() {
    return new Quat(-this.x, -this.y, -this.z, this.w);
  }
  normalize() {
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    return new Quat(this.x / l, this.y / l, this.z / l, this.w / l);
  }
  /** Rotates a body-frame vector into the world frame. */
  rotate(v: V3) {
    const { x, y, z, w } = this;
    // t = 2 * cross(q.xyz, v); v' = v + w * t + cross(q.xyz, t)
    const tx = 2 * (y * v.z - z * v.y),
      ty = 2 * (z * v.x - x * v.z),
      tz = 2 * (x * v.y - y * v.x);
    return new V3(
      v.x + w * tx + (y * tz - z * ty),
      v.y + w * ty + (z * tx - x * tz),
      v.z + w * tz + (x * ty - y * tx),
    );
  }
  /** Rotates a world-frame vector into the body frame. */
  unrotate(v: V3) {
    return this.conjugate().rotate(v);
  }
  /** Advances the orientation by a world-frame angular velocity over `dt`. */
  integrate(omega: V3, dt: number) {
    const spin = new Quat(omega.x, omega.y, omega.z, 0).multiply(this);
    return new Quat(
      this.x + 0.5 * dt * spin.x,
      this.y + 0.5 * dt * spin.y,
      this.z + 0.5 * dt * spin.z,
      this.w + 0.5 * dt * spin.w,
    ).normalize();
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const approach = (v: number, target: number, amount: number) =>
  v + clamp(target - v, -amount, amount);
export const degrees = Math.PI / 180;
