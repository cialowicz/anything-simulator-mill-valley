// The pizza scooter (specs/42-jobs.md#what-stars-earn): red, with Gio's delivery box, parked beside
// him once enough pizza stars have earned it.
import type { Activities } from '../gameplay/activities';
import type { Simulation } from '../gameplay/simulation';

const id = 'pizza-scooter';
const red = 0xc9302a;

/** Call each step: parks it the first time it's earned, and dresses each new one. */
export function pizzaScooter(game: Simulation, activities: Activities) {
  let parked = false;
  return () => {
    if (!parked && activities.earned('scooter')) {
      parked = true;
      game.parkExtra({ id, model: 'scooter', ...activities.map.scooter });
    }
    // One you made your car is replaced by a plain one, once you can't see its spot.
    const e = parked ? game.entry(id) : undefined;
    if (!e || e.loadout) return;
    game.fit(e, { badge: 'pizza', paint: e.paint ?? red });
  };
}
