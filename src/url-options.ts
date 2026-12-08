// Options on the game's address that aren't settings: where a running clock starts, and whether
// anything is discovered this visit. Tests and playtesting use them; none is saved.
// See specs/00-project-scaffold.md#browser-test-tools.

/** The hour `?hour=` starts a running clock at, 0–24 (24 is midnight), or null for none. */
export function startHour(search: string): number | null {
  const text = new URLSearchParams(search).get('hour');
  if (!text) return null;
  const hour = Number(text);
  if (!Number.isFinite(hour) || hour < 0 || hour > 24) return null;
  return hour % 24;
}

/** Whether places and the park's field guide are discovered this visit: not with `?discover=off`. */
export function discovering(search: string) {
  return new URLSearchParams(search).get('discover') !== 'off';
}
