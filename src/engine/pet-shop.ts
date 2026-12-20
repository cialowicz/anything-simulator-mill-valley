import { pets, type Pet } from '../gameplay/pets';
import { petParts } from '../world/pet-models';

// Orthographic portraits of the same meshes that walk out of the shop.
function portrait(pet: Pet) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 180;
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d')!;
  const faces = [];
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { mesh, pivot, glow } of petParts(pet)) {
    const { positions, normals, colors } = mesh;
    for (let i = 0; i < positions.length; i += 9) {
      if (normals[i] * 0.8 + normals[i + 1] * 0.2 - normals[i + 2] * 0.6 < 0) continue;
      const points = [];
      let depth = 0;
      for (let j = i; j < i + 9; j += 3) {
        const x = positions[j] + pivot[0],
          y = positions[j + 1] + pivot[1],
          z = positions[j + 2] + pivot[2];
        const u = x * 0.6 + z * 0.8,
          v = 0.2 * (x * 0.8 - z * 0.6) - y;
        left = Math.min(left, u);
        right = Math.max(right, u);
        top = Math.min(top, v);
        bottom = Math.max(bottom, v);
        depth += x * 0.8 + y * 0.2 - z * 0.6;
        points.push({ u, v });
      }
      const k = (i / 3) * 4;
      const light = glow ? 1.2 : 0.84 + 0.22 * normals[i + 1] - 0.14 * normals[i + 2];
      const color =
        'rgb(' +
        colors
          .slice(k, k + 3)
          .map((c) => Math.round(c * light))
          .join(',') +
        ')';
      faces.push({ points, depth, color });
    }
  }
  const scale = 144 / Math.max(right - left, bottom - top);
  g.translate(90 - (scale * (left + right)) / 2, 90 - (scale * (top + bottom)) / 2);
  for (const { points, color } of faces.sort((a, b) => a.depth - b.depth)) {
    g.beginPath();
    for (const { u, v } of points) g.lineTo(u * scale, v * scale);
    g.closePath();
    g.fillStyle = g.strokeStyle = color;
    g.fill();
    g.stroke();
  }
  return canvas;
}

export function visitPetShop(name: string, current: Pet | undefined, adopt: (choice?: Pet) => void, resume: () => void) {
  const panel = document.createElement('dialog');
  panel.id = 'pet-shop';
  panel.setAttribute('aria-labelledby', 'pet-title');
  panel.innerHTML =
    '<header><h2 id="pet-title"></h2><button type="button">Close</button></header><p>Take one companion along for free. Visit any pet store to switch.</p>';
  panel.querySelector('h2')!.textContent = name;
  panel.querySelector('button')!.onclick = () => panel.close();
  function choice(kind?: Pet) {
    const row = document.createElement('div');
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = kind ? pets[kind][0] : 'No pet';
    info.append(title);
    if (kind) {
      row.append(portrait(kind));
      info.append(pets[kind][1]);
    }
    const button = document.createElement('button');
    button.disabled = kind === current;
    button.textContent = button.disabled ? 'Selected' : kind ? 'Adopt' : 'Dismiss';
    button.setAttribute('aria-label', kind ? button.textContent + ' ' + title.textContent : current ? 'Dismiss companion' : 'No pet selected');
    button.onclick = () => {
      adopt(kind);
      panel.close();
    };
    row.append(info, button);
    panel.append(row);
  }
  for (const kind of Object.keys(pets) as Pet[]) choice(kind);
  choice();
  panel.onclose = () => {
    panel.remove();
    resume();
  };
  panel.onkeydown = (e) => e.stopPropagation();
  document.body.append(panel);
  panel.showModal();
}
