// The drivable lab's switch and readout (specs/67-dynamics-lab.md#the-switch-and-the-readout): with
// ?lab, O toggles driving aids. A strip at the top shows the current setting, with its speed, lateral g, sideslip and
// which axle is sliding.
import { Car } from '../physics/car';
import type { Simulation } from '../gameplay/simulation';
import { LabGauge, applyLabSetup, labSetup, nextLabSetup, type LabReading, type LabSetupId } from '../gameplay/vehicle-lab';

export function startVehicleLab(game: Simulation) {
  const strip = document.createElement('div');
  strip.id = 'vehicle-lab';
  strip.hidden = true;
  document.body.appendChild(strip);
  // O is a temporary comparison. Changing the saved setting overrides it.
  const preferred = (): LabSetupId => game.drivingAids === 'enabled' ? 'physical' : 'bare';
  let preference = preferred();
  let setup = preference;
  let gauge = new LabGauge();
  let driving: Car | null = null;
  let reading: LabReading | null = null;
  let shown = '';
  const car = () => {
    const physics = game.current?.physics;
    return physics instanceof Car && !physics.spec.tracks ? physics : null;
  };
  return {
    get setup() {
      return setup;
    },
    get reading() {
      return reading;
    },
    /** O: the next setup, on the car you're driving. False when you aren't driving one. */
    cycle() {
      const c = car();
      if (!c) return false;
      setup = nextLabSetup(setup);
      applyLabSetup(c, setup);
      return true;
    },
    /** After each physics step: keeps the car you drive on the setup, and reads it. */
    step(dt: number) {
      const changed = preferred() !== preference;
      if (changed) setup = preference = preferred();
      const c = car();
      if (!c) {
        driving = null;
        reading = null;
        return;
      }
      if (changed || c !== driving) applyLabSetup(c, setup);
      if (c !== driving) {
        driving = c;
        gauge = new LabGauge();
      }
      reading = gauge.update(c, dt);
    },
    /** Each frame: the strip, only while driving. */
    frame() {
      const c = car();
      const r = reading;
      let text = '';
      if (c && r) {
        const parts = [
          `<b>${labSetup(setup).label}</b> <kbd>O</kbd>`,
          `${r.kmh.toFixed(0)} km/h`,
          `${r.g.toFixed(2)} g`,
          `slide ${r.slide.toFixed(0)}°`,
          r.sliding ? `<span class="sliding">${r.sliding === 'both' ? 'both axles' : r.sliding} sliding</span>` : 'gripping',
        ];
        text = parts.join(' · ');
      }
      if (text === shown) return;
      shown = text;
      strip.hidden = !text;
      strip.innerHTML = text;
    },
  };
}
