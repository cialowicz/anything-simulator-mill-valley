// What the player reads: speeds in mph (an aircraft's airspeed in knots), distances in feet and miles, heights in feet. The
// game itself runs in meters and m/s; only the words on screen are converted.
export const feetPerMeter = 3.28084;
export const metersPerMile = 1609.344;

export const mph = (mps: number) => (mps * 3600) / metersPerMile;

export const speedText = (mps: number) => `${Math.round(Math.abs(mph(mps)))} mph`;

const knotsPerMeterPerSecond = 1.94384;

/** A speed already in knots, such as an airplane's flap limit. */
export const knotsText = (knots: number) => `${Math.round(Math.abs(knots))} kt`;

/** An aircraft's airspeed, in knots as pilots read it. */
export const airspeedText = (mps: number) => knotsText(mps * knotsPerMeterPerSecond);

/** Under a tenth of a mile in feet (to the nearest 10 ft), then miles to a tenth. */
export function distanceText(m: number) {
  if (m < metersPerMile / 10) return `${Math.round((m * feetPerMeter) / 10) * 10} ft`;
  return `${(m / metersPerMile).toFixed(1)} mi`;
}

export const heightText = (m: number) => `${Math.round(m * feetPerMeter)} ft`;

/** Climbing or descending, in feet per minute to the nearest 10, as pilots read it. */
export const climbText = (mps: number) => `${mps >= 0 ? '↑' : '↓'} ${Math.round((Math.abs(mps) * feetPerMeter * 60) / 10) * 10} ft/min`;
