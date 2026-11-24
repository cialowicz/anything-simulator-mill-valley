import type { Simulation } from '../gameplay/simulation';
import { Kind, type MillValley } from '../world/map';
import { groundColor } from '../world/terrain-mesh';

const METERS_PER_PIXEL = 4;
const compass = (dx: number, dz: number) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
const distanceText = (m: number) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');
const time = (seconds: number) => seconds.toFixed(2) + ' s';

/** Draws the whole map once; the minimap shows a moving window of it. */
function renderMap(world: MillValley) {
  const t = world.terrain;
  const base = document.createElement('canvas');
  base.width = t.cols;
  base.height = t.rows;
  const image = base.getContext('2d')!.createImageData(t.cols, t.rows);
  for (let r = 0; r < t.rows; r++)
    for (let c = 0; c < t.cols; c++) {
      const color = t.heights[r * t.cols + c] < 0 ? 0x3f7a99 : groundColor(t, c, r);
      const i = (r * t.cols + c) * 4;
      // Darken toward the hilltops' far side so the relief reads.
      image.data[i] = ((color >> 16) & 255) * 0.85;
      image.data[i + 1] = ((color >> 8) & 255) * 0.85;
      image.data[i + 2] = (color & 255) * 0.85;
      image.data[i + 3] = 255;
    }
  base.getContext('2d')!.putImageData(image, 0, 0);
  const map = document.createElement('canvas');
  map.width = Math.ceil(((t.cols - 1) * t.cell) / METERS_PER_PIXEL);
  map.height = Math.ceil(((t.rows - 1) * t.cell) / METERS_PER_PIXEL);
  const ctx = map.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(base, 0, 0, map.width, map.height);
  const px = (x: number) => (x - t.minX) / METERS_PER_PIXEL,
    pz = (z: number) => (z - t.minZ) / METERS_PER_PIXEL;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const styles: [Kind[], string, number, number[]][] = [
    [[Kind.Path, Kind.Footway], '#e8dcc0', 1, [2, 2]],
    [[Kind.Track], '#c58f52', 1.6, [4, 2]],
    [[Kind.Service], '#d8d6cf', 1.2, []],
    [[Kind.Residential], '#f4f2ea', 1.8, []],
    [[Kind.Tertiary, Kind.Link], '#fff8de', 2.6, []],
    [[Kind.Secondary, Kind.Primary], '#ffe9a6', 3.2, []],
    [[Kind.Motorway], '#f7c46b', 4, []],
    [[Kind.Runway], '#5d6264', 7, []],
  ];
  for (const [kinds, color, width, dash] of styles) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    for (const e of world.edges) {
      if (!kinds.includes(e.kind)) continue;
      e.points.forEach((p, i) => (i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z))));
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ff7a2f';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  world.race.forEach((p, i) => (i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z))));
  ctx.stroke();
  return { map, px, pz };
}

export function createHud(game: Simulation, world: MillValley, project: (x: number, y: number, z: number) => { x: number; y: number; z: number } | null) {
  const labels = Object.fromEntries(
    ['view', 'mode', 'activity', 'objective', 'record', 'speed', 'details', 'prompt', 'keys', 'location'].map((id) => [
      id,
      document.getElementById(id)!,
    ]),
  );
  const minimap = document.getElementById('map') as HTMLCanvasElement;
  const ctx = minimap.getContext('2d')!;
  const overlay = document.getElementById('overlay') as HTMLCanvasElement;
  const octx = overlay.getContext('2d')!;
  const { map, px, pz } = renderMap(world);
  const set = (id: string, text: string) => {
    if (labels[id].textContent !== text) labels[id].textContent = text;
  };

  function place(x: number, z: number) {
    if (world.raceDistance(x, z, 12) !== undefined) return 'Old Railroad Grade';
    const [a, b] = world.airfield.centerline;
    if (Math.hypot(x - (a.x + b.x) / 2, z - (a.z + b.z) / 2) < 650) return 'Richardson Bay Airfield';
    const road = world.roadAt(x, z);
    if (road?.name) return road.name;
    if (world.terrain.heightAt(x, z) < 0) return 'Richardson Bay';
    if (Math.hypot(x, z) < 400) return 'Downtown Mill Valley';
    if (world.terrain.heightAt(x, z) > 350) return 'Mt. Tamalpais';
    return 'Mill Valley';
  }

  function text() {
    const p = game.active;
    const c = game.current;
    const plane = game.plane;
    const name = game.vehicle?.name ?? 'On foot';
    set('view', game.firstPerson ? 'First person' : 'Third person');
    set('mode', name);
    const racing = game.mode === game.layout.raceVehicle;
    set('activity', plane ? (plane.airborne ? 'Flying' : 'Airfield') : racing ? 'Muddy time trial' : c ? 'Driving' : 'Free roam');
    // Objective and a pointer to the next thing worth doing.
    let objective: string;
    let target: { x: number; z: number; label: string } | null = null;
    if (plane) {
      const entry = c!;
      objective = 'Mouse up to take off · W throttle';
      if (plane.airborne) objective = 'Fly anywhere · land on runway 12/30';
      if (plane.landed && !plane.airborne) objective = 'Brake to a stop · Space';
      if (entry.complete) objective = 'Landing complete';
      if (plane.crashed) objective = plane.crashReason + ' · Press R';
      const [a, b] = world.airfield.centerline;
      target = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, label: 'Runway' };
    } else if (racing) {
      objective = game.result === null ? 'Drive up through the start gate' : 'Finished · ' + time(game.result);
      if (game.nextGate) {
        const last = game.layout.gates.length - 1;
        objective = (game.nextGate === last ? 'Finish line' : 'Checkpoint ' + game.nextGate) + ' · ' + time(game.elapsed);
      }
      const g = game.layout.gates[game.nextGate];
      target = { x: g.x, z: g.z, label: game.nextGate ? 'Gate' : 'Start' };
    } else if (c) {
      objective = 'Drive anywhere in Mill Valley';
      const t = world.places.trailhead;
      target = { x: t.x, z: t.z, label: 'Trail pickup' };
    } else {
      objective = game.nearby() ? 'Hop in!' : 'Explore on foot or find a ride';
      let best = Infinity;
      for (const e of game.vehicles) {
        const b = e.physics.body.position;
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        if (d < best) {
          best = d;
          target = { x: b.x, z: b.z, label: e.spec.name.split(' · ')[0] };
        }
      }
    }
    set('objective', objective);
    if (racing && game.best !== null) set('record', 'Session best · ' + time(game.best));
    else if (target) {
      const d = Math.hypot(target.x - p.x, target.z - p.z);
      set('record', d < 8 ? '' : `${target.label} · ${distanceText(d)} ${compass(target.x - p.x, target.z - p.z)}`);
    }
    if (plane) {
      const climb = plane.body.velocity.y;
      set('speed', Math.round(plane.airspeed * 3.6) + ' km/h');
      set(
        'details',
        `${Math.round(p.y)} m up · ${climb >= 0 ? '↑' : '↓'} ${Math.abs(climb).toFixed(0)} m/s · ${Math.round(plane.controls.throttle * 100)}% throttle`,
      );
    } else if (c) {
      set('speed', Math.round(Math.abs(p.speed) * 3.6) + ' km/h');
      const car = game.car;
      set('details', car?.flooded ? 'Engine flooded' : capitalize(game.surface) + (car?.wheels.some((w) => w.skidding) ? ' · skidding!' : ''));
    } else {
      const w = game.walker;
      set(
        'speed',
        game.knockedOut > 0
          ? 'Knocked out'
          : w.tumble
            ? w.tumble.mode === 'tuck' ? 'Rolling!' : 'Tumbling!'
            : w.getUp < 1
              ? 'Getting up'
              : w.swimming
                ? 'Swimming'
                : w.airborne
                  ? 'Jumping'
                  : p.speed > 5
                    ? 'Running'
                    : p.speed > 0.3
                      ? 'Walking'
                      : 'Standing',
      );
      set('details', `${Math.round(p.y)} m above the bay`);
    }
    const health = document.getElementById('health')!;
    const span = health.firstElementChild as HTMLElement;
    const width = Math.round(game.health) + '%';
    if (span.style.width !== width) span.style.width = width;
    health.setAttribute('aria-valuenow', String(Math.round(game.health)));
    health.classList.toggle('hurt', game.health < 60 && game.health >= 30);
    health.classList.toggle('low', game.health < 30);
    const nearby = game.nearby();
    let prompt = game.notice;
    if (!prompt) {
      if (!c) prompt = nearby ? (nearby.startsWith('npc:') ? 'E · Take the ' : 'E · Enter ') + game.targetName(nearby) : '';
      else if (game.car && Math.abs(p.speed) > 4) prompt = 'E · Jump out (ouch!)';
      else if (plane?.crashed) prompt = 'R · Reset aircraft';
      else if (plane?.stalled) prompt = '⚠ Stall! Lower the nose and add throttle';
      else if (game.car?.flooded) prompt = 'R · Tow the car back';
      else if (Math.abs(p.speed) <= 0.5 && !(plane?.airborne ?? false)) prompt = 'E · Exit ' + name;
    }
    set('prompt', prompt);
    set(
      'keys',
      plane
        ? 'Mouse aim (pull back to climb) · W/S throttle · A/D roll · ↓/↑ pitch · Space brakes · V view · R reset · Esc pause'
        : c
          ? 'W gas · S brake/reverse · A/D steer · Space handbrake · Mouse look · V view · R reset · Esc pause'
          : 'WASD walk · Shift run · Space jump · Mouse look · E enter or take a car · V view · R reset · Esc pause',
    );
    set('location', place(p.x, p.z));
    const heading = ((Math.round((-p.yaw * 180) / Math.PI) % 360) + 360) % 360;
    minimap.setAttribute('aria-label', `Local map, east ${Math.round(p.x)} m, north ${Math.round(-p.z)} m, heading ${heading}°`);
    drawMinimap(p, plane !== undefined, c !== undefined);
  }

  function drawMinimap(p: { x: number; z: number; yaw: number }, flying: boolean, driving: boolean) {
    const W = minimap.width,
      H = minimap.height;
    const metersPerPixel = flying ? 14 : driving ? 3 : 1.1;
    const s = METERS_PER_PIXEL / metersPerPixel;
    ctx.fillStyle = '#3f7a99';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(s, s);
    ctx.translate(-px(p.x), -pz(p.z));
    ctx.drawImage(map, 0, 0);
    if (game.mode === game.layout.raceVehicle) {
      const g = game.layout.gates[game.nextGate];
      ctx.fillStyle = '#ffe68e';
      ctx.beginPath();
      ctx.arc(px(g.x), pz(g.z), 5 / s, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const e of game.vehicles) {
      if (e.id === game.mode) continue;
      const b = e.physics.body.position;
      ctx.fillStyle = e.id === 'maluch' ? '#9ed755' : e.id === 'pickup' ? '#f5a551' : e.spec.kind === 'plane' ? '#ffffff' : '#bbd6e1';
      ctx.beginPath();
      ctx.arc(px(b.x), pz(b.z), 3.2 / s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-p.yaw);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1b2b20';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui';
    ctx.fillText('N', 8, 14);
  }

  /** Aim circle and nose marker for mouse flying. Call every frame. */
  function reticle() {
    const plane = game.plane;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = overlay.clientWidth,
      h = overlay.clientHeight;
    if (overlay.width !== Math.round(w * dpr) || overlay.height !== Math.round(h * dpr)) {
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, w, h);
    // A red flash around the edges when hurt, and a dim screen while knocked out.
    const since = game.time - game.lastHurt;
    if (since < 0.7 || game.knockedOut > 0) {
      const strength = game.knockedOut > 0 ? 0.55 : 0.45 * (1 - since / 0.7);
      const glow = octx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
      glow.addColorStop(0, 'rgba(160, 20, 10, 0)');
      glow.addColorStop(1, `rgba(160, 20, 10, ${strength})`);
      octx.fillStyle = glow;
      octx.fillRect(0, 0, w, h);
      if (game.knockedOut > 0) {
        octx.fillStyle = `rgba(10, 12, 14, ${Math.min(0.6, (3 - game.knockedOut) * 0.4)})`;
        octx.fillRect(0, 0, w, h);
      }
    }
    if (!plane || plane.crashed || game.paused) return;
    const b = plane.body;
    const aim = game.aim;
    const at = (dx: number, dy: number, dz: number) => project(b.position.x + dx * 800, b.position.y + dy * 800, b.position.z + dz * 800);
    const a = at(aim.x, aim.y, aim.z);
    const f = b.forward;
    const n = at(f.x, f.y, f.z);
    octx.lineWidth = 2;
    octx.strokeStyle = 'rgba(255,255,255,0.9)';
    octx.shadowColor = 'rgba(0,0,0,0.45)';
    octx.shadowBlur = 3;
    if (a && a.z > 0) {
      octx.beginPath();
      octx.arc(a.x, a.y, 13, 0, Math.PI * 2);
      octx.stroke();
      octx.beginPath();
      octx.arc(a.x, a.y, 2, 0, Math.PI * 2);
      octx.fillStyle = 'white';
      octx.fill();
    }
    if (n && n.z > 0) {
      octx.strokeStyle = plane.stalled ? 'rgba(255,120,90,0.95)' : 'rgba(197,231,138,0.95)';
      octx.beginPath();
      octx.moveTo(n.x - 9, n.y);
      octx.lineTo(n.x + 9, n.y);
      octx.moveTo(n.x, n.y - 9);
      octx.lineTo(n.x, n.y + 9);
      octx.stroke();
    }
    octx.shadowBlur = 0;
  }

  return { text, reticle };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
