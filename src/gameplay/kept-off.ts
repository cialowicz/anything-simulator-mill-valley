// Monsters, coyotes and lions kept off a piece of ground while something's on there
// (specs/63-fire-season.md#smokejumpers): nobody fights a fire and a monster at once.
import type { Monsters } from './monsters';

export interface Ground {
  x: number;
  z: number;
  radius: number;
}

export class KeptOff {
  private area: Ground | null = null;
  constructor(
    private readonly monsters: Pick<Monsters, 'options' | 'clear'>,
    private readonly wildlife: { shy: boolean },
  ) {}

  /** Keeps them off `ground` from now on, or off nowhere. */
  hold(ground: Ground | null) {
    const a = this.area;
    if (a === ground || (a && ground && a.x === ground.x && a.z === ground.z && a.radius === ground.radius)) return;
    const { safe } = this.monsters.options;
    if (a) safe.splice(safe.indexOf(a), 1);
    this.area = ground ? { ...ground } : null;
    this.wildlife.shy = !!ground;
    if (!this.area) return;
    const { x, z, radius } = this.area;
    safe.push(this.area);
    this.monsters.clear((mx, mz) => Math.hypot(mx - x, mz - z) < radius);
  }
}
