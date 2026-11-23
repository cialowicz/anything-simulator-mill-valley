// Richardson Bay Airfield: a fictional strip on fill in Richardson Bay, east of the US 101
// bridge. Mill Valley has no airport, so the game builds one where it collides with no
// real road or building. A causeway connects the apron to the Strawberry shore.
export const site = {
  center: { x: 3880, z: 3170 },
  // Heading of runway 30, radians clockwise from north. Runway 12 is the reciprocal.
  heading: (300 * Math.PI) / 180,
  length: 900,
  width: 30,
  // Positive offsets are on the north (Strawberry) side of the runway.
  taxiwayOffset: 75,
  causeway: [{ x: 4040, z: 2790 }],
};

export function airfield({ heightAt }) {
  const { center, heading, length, width, taxiwayOffset: offset } = site;
  const fx = Math.sin(heading),
    fz = -Math.cos(heading);
  // Unit vector to the right of runway 30 (north-north-east).
  const rx = -fz,
    rz = fx;
  const along = (t, side = 0) => ({
    x: center.x + fx * t + rx * side,
    z: center.z + fz * t + rz * side,
  });
  const centerline = [along(-length / 2), along(length / 2)];
  const elevation = Math.max(2.5, heightAt(center.x, center.z) + 0.5);
  const taxiways = [
    [along(-length / 2 + 40, offset), along(length / 2 - 40, offset)],
    [along(-length / 2 + 40), along(-length / 2 + 40, offset)],
    [along(length / 2 - 40), along(length / 2 - 40, offset)],
    [along(0), along(0, offset)],
  ];
  const apron = [
    along(-90, offset + 15),
    along(90, offset + 15),
    along(90, offset + 85),
    along(-90, offset + 85),
  ];
  const gate = along(0, offset + 85);
  // One level pad of fill under the runway, taxiway and apron.
  const pad = [
    along(-length / 2 - 40, -45),
    along(length / 2 + 40, -45),
    along(length / 2 + 40, offset + 100),
    along(-length / 2 - 40, offset + 100),
  ];
  return {
    centerline,
    width,
    elevation,
    taxiways,
    apron,
    heading,
    pad,
    causeway: [gate, ...site.causeway],
  };
}
