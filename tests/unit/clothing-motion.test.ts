import { describe, expect, it } from 'vitest';
import { Animator, type Motion } from '../../src/gameplay/animation';
import { shade, type MeshData } from '../../src/world/lowpoly';
import { heroLook, personModel } from '../../src/world/models';

function palette(mesh: MeshData) {
  const colors = new Set<number>();
  for (let i = 0; i < mesh.colors.length; i += 4) {
    colors.add((mesh.colors[i] << 16) | (mesh.colors[i + 1] << 8) | mesh.colors[i + 2]);
  }
  return colors;
}

describe('everyday clothing', () => {
  it.each(['tee', 'hoodie', 'long', 'jacket', 'tank'] as const)('keeps the chosen %s dye and shades the seams on the same shell', (top) => {
    const jacket = 0x824236;
    const model = personModel({ ...heroLook, jacket, top });
    const colors = palette(model.shell.mesh);
    const dye = top === 'jacket' ? jacket : heroLook.shirt;
    expect(colors).toContain(dye);
    expect(colors).toContain(shade(dye, -0.22));
    expect(colors).toContain(shade(heroLook.pants, -0.16));
    expect(colors).toContain(shade(heroLook.pants, 0.08));
    expect(palette(model.parts.leftShin.mesh)).toContain(shade(heroLook.shoes, -0.18));
    expect(model.shell.mesh.triangleCount).toBeLessThanOrEqual(816);
  });

  it.each([1.31, 1.79])('fits the jacket opening and hoodie pocket to the chest at %s m', (height) => {
    for (const top of ['jacket', 'hoodie'] as const) {
      const { positions } = personModel({ ...heroLook, height, top }).parts.chest.mesh;
      const widths = new Map<number, number>();
      for (let i = 0; i < positions.length; i += 3) {
        const x = Math.abs(positions[i]);
        const y = positions[i + 1];
        if (positions[i + 2] >= 0 || (top === 'hoodie' && y > height * 0.08)) continue;
        widths.set(y, Math.max(x, widths.get(y) ?? 0));
      }
      // Jacket lapels flare above the fastening. The pouch tapers above its hand openings.
      const rows = [...widths].sort(([a], [b]) => a - b);
      expect(rows.length).toBeGreaterThanOrEqual(3);
      const ratio = rows[rows.length - 1][1] / rows[0][1];
      if (top === 'jacket') expect(ratio).toBeGreaterThan(1.8);
      else expect(ratio).toBeLessThan(0.7);
    }
  });

  it('leaves bare legs, uniform trim and patterned sleeves alone', () => {
    const { pants, shirt } = heroLook;
    for (const bottom of ['shorts', 'skirt'] as const) {
      expect(palette(personModel({ ...heroLook, bottom }).shell.mesh)).not.toContain(shade(pants, 0.08));
    }
    for (const extra of [{ uniform: 'police' }, { camo: 'desert' }] as const) {
      expect(palette(personModel({ ...heroLook, ...extra }).shell.mesh)).not.toContain(shade(shirt, -0.22));
    }
  });
});

const standing: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75 };

describe('weight transfer on foot', () => {
  it.each([30, 60, 120])('loads the shoulders smoothly and settles without changing foot contact at %i Hz', (hz) => {
    for (const from of [0, 6]) {
      const motion = { ...standing, forward: 6 - from };
      const actor = new Animator();
      const steady = new Animator();
      actor.update(0, { ...standing, forward: from });
      steady.update(0, motion);
      let peak = 0;
      let last = 0;
      for (let i = 0; i < hz; i++) {
        const a = actor.update(1 / hz, motion);
        const b = steady.update(1 / hz, motion);
        const pitch = a.joints.chest[0] - b.joints.chest[0];
        expect(Math.abs(pitch - last)).toBeLessThan(4);
        last = pitch;
        peak = Math.max(peak, from === 0 ? -pitch : pitch);
        expect(Math.abs(pitch + a.joints.head[0] - b.joints.head[0])).toBeLessThan(2);
        expect(a.bob).toBe(b.bob);
        expect(a.joints.leftShin).toEqual(b.joints.leftShin);
        expect(a.joints.rightThigh).toEqual(b.joints.rightThigh);
      }
      expect(peak).toBeGreaterThan(4);
      expect(peak).toBeLessThan(8);
      expect(Math.abs(last)).toBeLessThan(0.2);
    }
  });

  it('forgets a speed change during a conversation and resumes without a false launch', () => {
    const moving = new Animator();
    const steady = new Animator();
    moving.update(0, standing);
    steady.update(0, { ...standing, forward: 6 });
    for (let i = 0; i < 90; i++) {
      const motion: Motion = i < 6 || i >= 60 ? { ...standing, forward: 6 } : { ...standing, gesture: 'talk' };
      const a = moving.update(1 / 60, motion);
      const b = steady.update(1 / 60, motion);
      if (i === 5) expect(a.joints.chest[0]).toBeLessThan(b.joints.chest[0] - 4);
      if (i >= 45) expect(a.joints).toEqual(b.joints);
    }
  });

  it('shares a turn between the head and shoulders while keeping the gaze ahead', () => {
    const turn = new Animator();
    const straight = new Animator();
    for (let i = 0; i <= 30; i++) {
      const a = turn.update(1 / 60, { ...standing, yaw: i / 30 }).joints;
      const b = straight.update(1 / 60, { ...standing, yaw: 0 }).joints;
      if (i < 30) continue;
      const shoulders = a.chest[1] - b.chest[1];
      const head = a.head[1] - b.head[1];
      expect(shoulders).toBeGreaterThan(2);
      expect(head).toBeGreaterThan(shoulders);
      expect(head + shoulders).toBeCloseTo(13.5, 0);
    }
  });
});

it.each([1.24, 1.75])('curves the cap bill and crosses the instep with three laces at %s m', height => {
  const look = { ...heroLook, height };
  const { head, leftShin, rightShin } = personModel(look).parts;
  const front = head.mesh.bounds().min[2];
  const bill = head.mesh.positions.filter((_, i, p) => i % 3 === 1 && Math.abs(p[i + 1] - front) < 1e-6);
  // The middle of the leading edge sits higher than the two corners.
  expect(new Set(bill).size).toBeGreaterThanOrEqual(4);
  const laces = shade(look.shoes, -0.42);
  for (const shin of [leftShin, rightShin]) {
    const m = shin.mesh;
    const rows = new Set<number>();
    for (let i = 0; i < m.vertexCount; i++) {
      const [r, g, b] = m.colors.slice(i * 4, i * 4 + 3);
      if ((r << 16 | g << 8 | b) !== laces) continue;
      rows.add(m.positions[3 * i + 2]);
      expect(m.normals[3 * i + 1]).toBeGreaterThan(0);
    }
    expect(rows.size).toBe(6);
  }
  for (const uniform of ['fire', 'cargo'] as const)
    expect(palette(personModel({ ...look, uniform }).parts.leftShin.mesh)).not.toContain(laces);
  expect(palette(personModel({ ...look, boots: 'army' }).parts.leftShin.mesh)).not.toContain(laces);
});
