import type { Simulation, VehicleEntry } from './simulation';
import type { CarStyle, VehicleSpec } from './vehicles';
import { washLane, washLocal, washPoint, type WashSite } from '../world/wash-sites';
import { Car } from '../physics/car';

const styles = new Set<CarStyle>(['maluch', 'compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'pickup',
  'sedan', 'police', 'sport', 'suv', 'wagon', 'rs6', 'rstron', 'grpb', 'wrc', 'nightcar', 'webcar']);
export const washable = (spec: VehicleSpec) => spec.kind === 'car' && !spec.formula && styles.has(spec.style);
export const washStage = (t: number) => t < 2 ? 'foam' : t < 5 ? 'brushes' : t < 7 ? 'rinse' : 'dry';

const eps = 1e-8;
export function onWashPad(site: WashSite, p: { x: number; z: number }, yaw: number) {
  const { along, right } = washLocal(site, p);
  return along >= washLane.stopLine - 2 - eps && along <= washLane.sideBrushes + eps &&
    Math.abs(right) <= washLane.beltHalfWidth + eps && Math.cos(yaw - site.yaw) >= Math.cos(Math.PI / 6) - eps;
}

// Reach the center at four seconds so even a late start stays under the brushes.
function beltPosition(start: number, t: number) {
  return t < 4 ? start * (1 - t / 4) : (t - 4) * 2.5;
}

interface Ride {
  site: WashSite;
  entry: VehicleEntry;
  elapsed: number;
  start: { along: number; right: number };
  wheelPhase: number[];
  turn: number;
  blocked: boolean;
  x: number;
  z: number;
}

function blocked(game: Simulation, site: WashSite, from: number, y: number) {
  function inside(p: { x: number; z: number }, radius = 0.4) {
    const { along, right } = washLocal(site, p);
    return Math.abs(right) < 1.65 + radius && along > from - 3 - radius && along < 14 + radius;
  }
  for (const e of game.vehicles) {
    const p = e.physics.body.position;
    if (e === game.current || Math.abs(p.y - y) > 5 || Math.hypot(site.x - p.x, site.z - p.z) > 40) continue;
    if (e.physics.footprint().some(c => inside(c, c.radius))) return true;
  }
  for (const source of [game.npcs, game.others]) {
    if (source?.obstacles(site.x, site.z, 22).some(o => o.circles.some(c => c.y0 < y + 3 && c.y1 > y - 1 && inside(c, c.radius)))) return true;
  }
  return game.others?.onFoot?.().some(p => Math.abs(p.y - y) < 3 && inside(p)) ||
    game.npcs?.people?.some(p => inside(p)) || false;
}

export class CarWash {
  sites: WashSite[] = [];
  ride: Ride | null = null;
  waiting: WashSite | null = null;
  private wait = 0;
  completed = 0;

  cancel() {
    this.ride = this.waiting = null;
    this.wait = 0;
  }

  /** True exactly once, on the frame the rear bumper clears the dryer. */
  step(game: Simulation, entry: VehicleEntry, dt: number) {
    const car = entry.physics;
    if (!(car instanceof Car) || car.trailer || car.flooded || !washable(entry.spec) || entry.condition <= 0 ||
      entry.burning !== undefined || car.body.up.y < 0.7 || !car.wheels.some(w => w.contact)) return this.cancel();
    const b = car.body, p = b.position, ride = this.ride;
    if (!ride) {
      const site = this.sites.find(s => Math.abs(p.x - s.x) < 15 && Math.abs(p.z - s.z) < 15 && onWashPad(s, p, b.yaw));
      if (!site) return this.cancel();
      if (site !== this.waiting) game.message('Stop for a free car wash', 2);
      this.waiting = site;
      const start = washLocal(site, p);
      if (b.velocity.length() > 1.5) {
        this.wait = 0;
        return;
      }
      if (blocked(game, site, start.along, p.y)) {
        game.message('Car wash · Waiting for a clear lane', 0.5);
        this.wait = 0;
        return;
      }
      this.wait += dt;
      if (this.wait + eps < 1) return;
      game.message(site.name + ' · Here come the suds!', 1.8);
      const turn = b.yaw - site.yaw;
      this.ride = {
        site, entry, start, turn: Math.atan2(Math.sin(turn), Math.cos(turn)), elapsed: 0,
        blocked: false, x: p.x, z: p.z, wheelPhase: car.wheels.map(w => w.spin),
      };
      return;
    }
    if (entry !== ride.entry || Math.hypot(p.x - ride.x, p.z - ride.z) > 0.75) return this.cancel();
    const { site, start } = ride;
    const before = ride.elapsed;
    ride.blocked = blocked(game, site, washLocal(site, p).along, p.y);
    if (ride.blocked) game.message('Car wash · Waiting for a clear lane', 0.5);
    else ride.elapsed = Math.min(8, before + dt);
    const t = ride.elapsed;
    const align = Math.max(0, 1 - t / 1.4) ** 2;
    const along = beltPosition(start.along, t);
    const distance = along - beltPosition(start.along, before);
    const next = washPoint(site, along, start.right * align);
    car.place(game.world, next.x, next.z, site.yaw + ride.turn * align, p.y + 1);
    ride.x = b.position.x;
    ride.z = b.position.z;
    const done = t + eps >= 8;
    b.wake();
    b.velocity = b.forward.scale(done || dt <= 0 ? 0 : distance / dt);
    // Placement can clear wheel rotation. The belt owns the phase throughout the ride.
    car.wheels.forEach((w, i) => {
      w.steer = 0;
      w.rate = car.speed / w.radius;
      w.spin = ride.wheelPhase[i] + (along - start.along) / w.radius;
    });
    if (done) {
      this.cancel();
      this.completed++;
      return true;
    }
  }
}
