import { describe, expect, it } from 'vitest';
import { MeshData, decalLayer, gradient, insetPolygon, mix, orientToward, packPlaced, shade, turn, type Vec3 } from '../../src/world/lowpoly';

// Every triangle's stored normal must match its winding and point away from the center.
function expectOutward(mesh: MeshData, center: Vec3) {
  const p = mesh.positions,
    n = mesh.normals;
  expect(mesh.vertexCount % 3).toBe(0);
  for (let i = 0; i < p.length; i += 9) {
    const a: Vec3 = [p[i], p[i + 1], p[i + 2]];
    const b: Vec3 = [p[i + 3], p[i + 4], p[i + 5]];
    const c: Vec3 = [p[i + 6], p[i + 7], p[i + 8]];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const wind = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const normal = [n[i], n[i + 1], n[i + 2]];
    expect(wind[0] * normal[0] + wind[1] * normal[1] + wind[2] * normal[2]).toBeGreaterThan(0);
    const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3 - center[k]);
    expect(mid[0] * normal[0] + mid[1] * normal[1] + mid[2] * normal[2]).toBeGreaterThan(0);
  }
}

describe('low-poly mesh builder', () => {
  it('builds boxes, tapered boxes, cylinders, cones and blobs that face outward', () => {
    expectOutward(new MeshData().box(1, 2, 3, 2, 1, 4, 0x808080), [1, 2, 3]);
    expectOutward(new MeshData().box(0, 0, 0, 2, 2, 2, 0x808080, [0.5, 0.7]), [0, 0, 0]);
    expectOutward(new MeshData().cylinder([0, 0, 0], [0, 2, 0], 1, 1, 8, 0x808080), [0, 1, 0]);
    expectOutward(new MeshData().cylinder([0, 0, 0], [2, 0, 0], 0.5, 0.5, 6, 0x808080), [1, 0, 0]);
    expectOutward(new MeshData().cylinder([0, 0, 0], [0, 0, -3], 1, 0.2, 7, 0x808080), [0, 0, -1.2]);
    expectOutward(new MeshData().blob(0, 1, 0, 1, 0.7, 1.2, 0x808080, 7), [0, 1, 0]);
  });

  // `polygon` fans from the first point: across a dent, the fan's triangle came out inside out
  // (the boats' transoms, the pterosaur's wings).
  it('fills a concave outline with every triangle facing the front, covering just its area', () => {
    // A transom: the keel, a chine dented in, the sheer, and back down the other side.
    const transom: Vec3[] = [
      [0, 0, 2],
      [0.94, 0.5, 2],
      [1.1, 0.55, 2],
      [-1.1, 0.55, 2],
      [-0.94, 0.5, 2],
    ];
    const fan = new MeshData().polygon(transom, 0x808080);
    const area = (m: MeshData) => {
      let t = 0;
      for (let i = 0; i < m.positions.length; i += 9) {
        const p = m.positions;
        t += ((p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 4] - p[i + 1]) * (p[i + 6] - p[i])) / 2;
      }
      return t;
    };
    const wound = (m: MeshData) => {
      const out: number[] = [];
      for (let i = 0; i < m.positions.length; i += 9) {
        const p = m.positions;
        if (((p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 4] - p[i + 1]) * (p[i + 6] - p[i])) * m.normals[i + 2] <= 0) out.push(i / 9);
      }
      return out;
    };
    expect(wound(fan).length).toBeGreaterThan(0);
    const filled = new MeshData().outline(transom, 0x808080);
    expect(wound(filled)).toEqual([]);
    expect(filled.triangleCount).toBe(3);
    // The shoelace area of the outline.
    const shoelace = transom.reduce((t, p, i) => t + (p[0] * transom[(i + 1) % 5][1] - transom[(i + 1) % 5][0] * p[1]) / 2, 0);
    expect(area(filled)).toBeCloseTo(shoelace, 9);
    // A convex outline fills as a fan does, triangle for triangle in area.
    const square: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    expect(area(new MeshData().outline(square, 0x808080))).toBeCloseTo(1, 9);
    expect(wound(new MeshData().outline(square, 0x808080))).toEqual([]);
  });

  // One mesh for every airfield's buildings spanned 26 km, and stretched the sun's shadow
  // depth over all of it: nothing near the ground cast a shadow anywhere on the map.
  it('splits into pieces by ground square, keeping every triangle, its normal and color', () => {
    const mesh = new MeshData().box(10, 1, 10, 2, 2, 2, 0x804020).box(5100, 1, -3100, 4, 2, 4, 0x208040).box(40, 1, 60, 2, 2, 2, 0x804020);
    const parts = mesh.split(500);
    expect(parts).toHaveLength(2);
    expect(parts.reduce((n, p) => n + p.triangleCount, 0)).toBe(mesh.triangleCount);
    for (const part of parts) {
      const { min, max } = part.bounds();
      expect(max[0] - min[0]).toBeLessThan(500);
      expect(max[2] - min[2]).toBeLessThan(500);
      expect(part.normals).toHaveLength(part.positions.length);
      expect(part.colors).toHaveLength((part.positions.length / 3) * 4);
    }
    const far = parts.find((p) => p.bounds().min[0] > 1000)!;
    expect(far.colors.slice(0, 4)).toEqual(new MeshData().box(0, 0, 0, 4, 2, 4, 0x208040).colors.slice(0, 4));
    expectOutward(far, [5100, 1, -3100]);
  });

  it('lofts rings into a closed tube and mirrors without flipping faces', () => {
    const ring = (z: number, r: number): Vec3[] => [
      [-r, 0, z],
      [0, r, z],
      [r, 0, z],
      [0, -r, z],
    ];
    expectOutward(new MeshData().loft([ring(0, 1), ring(1, 1.2), ring(2, 0.8)], 0x808080), [0, 0, 1]);
    const half = new MeshData().box(1.5, 0, 0, 1, 1, 1, 0x808080);
    half.mirrorX();
    expect(half.triangleCount).toBe(24);
    // The mirrored copy is appended after the original twelve triangles.
    const mirrored = new MeshData();
    mirrored.positions.push(...half.positions.slice(36 * 3));
    mirrored.normals.push(...half.normals.slice(36 * 3));
    expectOutward(mirrored, [-1.5, 0, 0]);
  });

  it('shades every plain color into a gentle bottom-to-top gradient', () => {
    const g = gradient(0x808080);
    expect(g.bottom).toBeLessThan(0x808080);
    expect(g.top).toBeGreaterThan(0x808080);
    expect(shade(0xffffff, 0.5)).toBe(0xffffff);
    expect(mix(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    const mesh = new MeshData().box(0, 0.5, 0, 1, 1, 1, { bottom: 0x000000, top: 0xffffff });
    const ys = [],
      reds = [];
    for (let i = 0; i < mesh.vertexCount; i++) {
      ys.push(mesh.positions[i * 3 + 1]);
      reds.push(mesh.colors[i * 4]);
    }
    for (let i = 0; i < ys.length; i++) expect(reds[i]).toBe(ys[i] > 0.5 ? 255 : 0);
  });
});

describe('low-poly helpers for the model library', () => {
  const ring = (z: number, r: number): Vec3[] => [
    [-r, 0, z],
    [0, r, z],
    [r, 0, z],
    [0, -r, z],
  ];

  it('tubes face outward whichever way their rings are wound', () => {
    expectOutward(new MeshData().tube([ring(0, 1), ring(1, 1.2), ring(2, 0.8)], 0x808080), [0, 0, 1]);
    const reversed = [ring(0, 1), ring(1, 1.2), ring(2, 0.8)].map((r) => r.slice().reverse());
    expectOutward(new MeshData().tube(reversed, 0x808080), [0, 0, 1]);
    // Same triangle count as a capped loft of convex rings.
    expect(new MeshData().tube(reversed, 0x808080).triangleCount).toBe(
      new MeshData().loft([ring(0, 1), ring(1, 1.2), ring(2, 0.8)], 0x808080).triangleCount,
    );
    expect(new MeshData().tube([ring(0, 1), ring(1, 1)], 0x808080, { caps: false }).triangleCount).toBe(8);
  });

  it('paints tube faces per segment and side, and caps concave rings with a fan', () => {
    const colors: number[] = [];
    const mesh = new MeshData().tube([ring(0, 1), ring(1, 1)], (segment, side) => {
      const c = segment === 0 && side === 1 ? 0xff0000 : 0x0000ff;
      colors.push(c);
      return { bottom: c, top: c };
    });
    expect(mesh.colors.filter((_, i) => i % 4 === 0 && mesh.colors[i] === 255).length).toBe(6);
    // A notched ring (concave) still produces outward faces.
    const notched = (z: number): Vec3[] => [
      [-1, -1, z],
      [-1, 1, z],
      [0, 0.4, z],
      [1, 1, z],
      [1, -1, z],
    ];
    expectOutward(new MeshData().tube([notched(0), notched(2)], 0x808080), [0, 0, 1]);
  });

  it('builds cones and icosahedral lumps that face outward', () => {
    const cone = new MeshData().cone([0, 0, 0], [0, 3, 0], 1, 7, 0x808080);
    expect(cone.triangleCount).toBe(7 + 5);
    expectOutward(cone, [0, 0.75, 0]);
    expectOutward(new MeshData().cone([0, 1, 0], [2, 1, 0], 0.5, 5, 0x808080, false), [0.5, 1, 0]);
    const lump = new MeshData().lump(1, 2, 3, 1, 0.6, 1.4, 0x808080);
    expect(lump.triangleCount).toBe(20);
    expectOutward(lump, [1, 2, 3]);
  });

  it('insets convex polygons by an even margin and lifts them off the surface', () => {
    const square: Vec3[] = [
      [0, 0, 0],
      [2, 0, 0],
      [2, 1, 0],
      [0, 1, 0],
    ];
    const inner = insetPolygon(square, 0.1, 0.01);
    expect(inner).toHaveLength(4);
    const expected = [
      [0.1, 0.1, 0.01],
      [1.9, 0.1, 0.01],
      [1.9, 0.9, 0.01],
      [0.1, 0.9, 0.01],
    ];
    inner.forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo(expected[i][k], 9)));
    // Too large a margin collapses toward the centroid instead of turning inside out.
    const collapsed = insetPolygon(square, 5);
    for (const p of collapsed) {
      expect(p[0]).toBeGreaterThanOrEqual(0);
      expect(p[0]).toBeLessThanOrEqual(2);
      expect(p[1]).toBeGreaterThanOrEqual(0);
      expect(p[1]).toBeLessThanOrEqual(1);
    }
  });
});

describe('depth layers', () => {
  const alphas = (mesh: MeshData) => mesh.colors.filter((_, i) => i % 4 === 3);
  const square: Vec3[] = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
  ];

  it('stores no layer as opaque alpha, so plain geometry is unchanged', () => {
    const mesh = new MeshData().polygon(square, 0x336699);
    expect(alphas(mesh)).toEqual(Array(6).fill(255));
    expect(alphas(new MeshData().box(0, 0, 0, 1, 1, 1, 0x808080)).every((a) => a === 255)).toBe(true);
  });

  it('stores a layer as 255 minus the layer, for the whole polygon or per corner', () => {
    expect(alphas(new MeshData().polygon(square, 0x336699, 9))).toEqual(Array(6).fill(246));
    // A fan from corner 0: triangles (0, 1, 2) and (0, 2, 3).
    expect(alphas(new MeshData().polygon(square, 0x336699, [4, 4, 12, 12]))).toEqual([251, 251, 243, 251, 243, 243]);
    // Rounded and clamped to what a byte holds.
    expect(alphas(new MeshData().polygon(square, 0x336699, [2.6, -3, 300, 0]))).toEqual([252, 255, 0, 252, 0, 255]);
  });

  it('keeps layers through append and mirroring', () => {
    const part = new MeshData().polygon(square, 0x336699, 7);
    const whole = new MeshData().append(part).mirrorX();
    expect(alphas(whole).every((a) => a === 248)).toBe(true);
  });

  it('gives decals one layer for every 5 mm they stand out', () => {
    expect(decalLayer(0)).toBe(0);
    expect(decalLayer(0.02)).toBe(4);
    expect(decalLayer(0.025)).toBe(5);
    expect(decalLayer(0.045)).toBe(9);
    expect(decalLayer(0.06)).toBe(12);
    expect(decalLayer(0.12)).toBe(12);
    // Farther out is always at least as high.
    for (let mm = 0; mm < 100; mm++) expect(decalLayer((mm + 1) / 1000)).toBeGreaterThanOrEqual(decalLayer(mm / 1000));
  });
});

describe('placement helpers', () => {
  it('orients polygons toward a point and turns parts about an axis', () => {
    const square: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    const front = new MeshData().polygon(orientToward(square, [0.5, 0.5, -5]), 0x808080);
    expect(front.normals[2]).toBeCloseTo(-1, 9);
    const back = new MeshData().polygon(orientToward(square, [0.5, 0.5, 5]), 0x808080);
    expect(back.normals[2]).toBeCloseTo(1, 9);

    const [point, normal] = turn('y', Math.PI / 2, [10, 0, 0]);
    point([1, 0, 0]).forEach((v, k) => expect(v).toBeCloseTo([10, 0, -1][k], 9));
    normal([0, 0, 1]).forEach((v, k) => expect(v).toBeCloseTo([1, 0, 0][k], 9));
    turn('x', Math.PI / 2)[0]([0, 1, 0]).forEach((v, k) => expect(v).toBeCloseTo([0, 0, 1][k], 9));
    turn('z', Math.PI / 2)[0]([1, 0, 0]).forEach((v, k) => expect(v).toBeCloseTo([0, 1, 0][k], 9));
    // Turned boxes still face outward.
    const box = new MeshData().append(new MeshData().box(0, 0, 0, 1, 2, 3, 0x808080), ...turn('x', 0.7, [1, 2, 3]));
    expectOutward(box, [1, 2, 3]);
  });
});

describe('appending a big mesh', () => {
  it("doesn't overflow the stack copying hundreds of thousands of vertices' colors", () => {
    const big = new MeshData();
    for (let i = 0; i < 20000; i++) big.box(i, 0, 0, 1, 1, 1, 0x808080);
    const into = new MeshData().append(big);
    expect(into.colors.length).toBe(big.colors.length);
    expect(into.positions.length).toBe(big.positions.length);
  });
});

describe('soft and hard edges (specs/07-low-poly-look.md#form)', () => {
  const normalAt = (m: MeshData, i: number): Vec3 => [m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2]];
  const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;

  it('shares normals between faces less than the angle apart, so a round form shades round', () => {
    const m = new MeshData().blob(0, 0, 0, 1, 1, 1, 0x808080, 8);
    const flat = new MeshData().blob(0, 0, 0, 1, 1, 1, 0x808080, 8);
    m.smooth();
    // Every corner's normal now points (nearly) away from the middle, not along its face.
    let worst = 1;
    for (let i = 0; i < m.vertexCount; i++) {
      const p: Vec3 = [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
      const l = Math.hypot(...p);
      const n = normalAt(m, i);
      worst = Math.min(worst, (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / l);
    }
    expect(worst).toBeGreaterThan(0.9);
    expect(m.normals).not.toEqual(flat.normals);
    expect(m.positions).toEqual(flat.positions);
    expect(m.colors).toEqual(flat.colors);
  });

  it("keeps a box's 90° edges hard", () => {
    const m = new MeshData().box(0, 0, 0, 1, 1, 1, 0x808080);
    const before = [...m.normals];
    m.smooth();
    expect(m.normals).toEqual(before);
  });

  it('turns about the angle, and leaves unit normals', () => {
    // Two quads meeting at 30°: smoothed at 40°, kept hard at 20°.
    const hinge = () => {
      const m = new MeshData();
      m.polygon([[0, 0, 0], [1, 0, 0], [1, 0, -1], [0, 0, -1]], 0x808080);
      const t = (30 * Math.PI) / 180;
      m.polygon([[1, 0, 0], [1 + Math.cos(t), Math.sin(t), 0], [1 + Math.cos(t), Math.sin(t), -1], [1, 0, -1]], 0x808080);
      return m;
    };
    const soft = hinge().smooth(40),
      hard = hinge().smooth(20);
    // The corners at (1, 0, 0), from both quads.
    const shared = [...Array(soft.vertexCount).keys()].filter((i) => Math.abs(soft.positions[i * 3] - 1) < 1e-9 && Math.abs(soft.positions[i * 3 + 2]) < 1e-9);
    expect(shared.length).toBeGreaterThan(1);
    const normals = shared.map((i) => normalAt(soft, i));
    expect(normals.every((n) => near(n, normals[0]))).toBe(true);
    expect(shared.map((i) => normalAt(hard, i)).some((n) => !near(n, normalAt(hard, shared[0])))).toBe(true);
    for (let i = 0; i < soft.vertexCount; i++) expect(Math.hypot(...normalAt(soft, i))).toBeCloseTo(1, 6);
  });
});

describe('packPlaced', () => {
  it('packs copies of meshes, each turned by its yaw and moved, as appending them placed one by one does', () => {
    const car = new MeshData();
    car.box(0.3, 0.5, -0.2, 1.8, 1, 4.2, 0xc03020);
    car.box(0, 1.2, 0.4, 1.5, 0.5, 2, 0x203040);
    const wheel = new MeshData();
    wheel.box(0, 0.3, 0, 0.3, 0.6, 0.6, 0x111111);
    const items = [
      { mesh: car, x: 10, y: 2, z: -5, yaw: 0.7 },
      { mesh: wheel, x: -3, y: 0.5, z: 8, yaw: -2.1 },
      { mesh: car, x: 40, y: 7, z: 12, yaw: Math.PI },
    ];
    const expected = new MeshData();
    for (const { mesh, x, y, z, yaw } of items) {
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      expected.append(
        mesh,
        ([px, py, pz]) => [x + px * c + pz * s, y + py, z - px * s + pz * c],
        ([nx, ny, nz]) => [nx * c + nz * s, ny, -nx * s + nz * c],
      );
    }
    const packed = packPlaced(items);
    expect(packed.vertexCount).toBe(expected.vertexCount);
    expect(packed.positions).toBeInstanceOf(Float32Array);
    expect([...packed.positions].map((v) => +v.toFixed(4))).toEqual(expected.positions.map((v) => +Math.fround(v).toFixed(4)));
    expect([...packed.normals].map((v) => +v.toFixed(4))).toEqual(expected.normals.map((v) => +Math.fround(v).toFixed(4)));
    expect([...packed.colors]).toEqual(expected.colors);
  });

  it('packs nothing into an empty mesh', () => {
    const packed = packPlaced([]);
    expect(packed.vertexCount).toBe(0);
    expect(packed.positions.length).toBe(0);
  });
});
