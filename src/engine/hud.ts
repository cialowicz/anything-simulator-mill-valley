import { gateZ, Simulation } from '../gameplay/simulation';
import { trailCenter } from '../world/scenery';
import { models } from '../gameplay/fleet';
const time = (seconds: number) => seconds.toFixed(2) + ' s';
export function createHud(game: Simulation) {
  const labels = Object.fromEntries(
    [
      'view',
      'mode',
      'activity',
      'objective',
      'record',
      'speed',
      'details',
      'prompt',
      'keys',
      'location',
    ].map((id) => [id, document.getElementById(id)!]),
  );
  const map = document.getElementById('map') as HTMLCanvasElement;
  const ctx = map.getContext('2d')!;
  return () => {
    const p = game.active;
    const target = game.nearby();
    const flying = game.flying;
    const name = game.vehicle?.name ?? 'On foot';
    labels.view.textContent = game.firstPerson ? 'First person' : 'Third person';
    labels.mode.textContent = name;
    labels.activity.textContent = flying
      ? 'Airfield'
      : game.mode === 'pickup'
        ? 'Muddy time trial'
        : 'Free roam';
    let instruction: string;
    if (flying) {
      instruction = 'Take off at 24 m/s · Hold ↑';
      if (p.airborne) instruction = 'Circle town and return to the runway';
      if (p.landed) instruction = 'Brake to a stop';
      if (p.complete) instruction = 'Landing complete';
      if (p.crashed) instruction = 'Press R to reset';
    } else if (game.mode === 'pickup') {
      instruction =
        game.result === null ? 'Cross the start gate' : 'Finished · ' + time(game.result);
      if (game.nextGate) {
        const gate = game.nextGate === 4 ? 'Finish line' : 'Checkpoint ' + game.nextGate;
        instruction = gate + ' · ' + time(game.elapsed);
      }
    } else {
      instruction =
        game.mode === 'maluch' ? 'Explore town or find the pickup' : 'Explore the city block';
    }
    labels.objective.textContent = instruction;
    const guideToPlane = flying || p.z < -125;
    const guideIds = guideToPlane ? ['plane', 'jet'] : ['pickup'];
    const distanceTo = (point: { x: number; z: number }) =>
      Math.hypot(p.x - point.x, p.z - point.z);
    const doors = guideIds.flatMap((id) => [game.entryPoint(id, 1), game.entryPoint(id, -1)]);
    const destination = doors.reduce((a, b) => (distanceTo(a) <= distanceTo(b) ? a : b));
    const targetX = flying ? 15 : destination.x;
    const targetZ = flying ? -365 : destination.z;
    const distance = Math.round(Math.hypot(targetX - p.x, targetZ - p.z));
    const bearing = Math.atan2(targetX - p.x, p.z - targetZ);
    const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][
      (Math.round(bearing / (Math.PI / 4)) + 8) % 8
    ];
    if (game.mode === 'pickup')
      labels.record.textContent = game.best === null ? '' : 'Session best · ' + time(game.best);
    else
      labels.record.textContent =
        (flying ? 'Runway' : guideToPlane ? 'Aircraft' : 'Pickup') +
        ' · ' +
        distance +
        ' m ' +
        compass;
    labels.speed.textContent = flying
      ? Math.round(p.speed) + ' m/s'
      : game.mode === 'foot'
        ? 'Walking'
        : Math.round(Math.abs(p.speed) * 3.6) + ' km/h';
    labels.details.textContent = flying
      ? Math.round(p.y) + ' m altitude · ' + Math.round(p.throttle * 100) + '% throttle'
      : game.mode === 'foot'
        ? 'Town & airfield'
        : game.surface;
    labels.prompt.textContent =
      game.notice ||
      (game.mode === 'foot'
        ? target
          ? 'E · Enter ' + models[game.spots[target].model].name
          : ''
        : p.crashed
          ? 'R · Reset aircraft'
          : Math.abs(p.speed) <= 0.5 && !p.airborne
            ? 'E · Exit ' + name
            : '');
    labels.keys.textContent =
      (flying
        ? 'W/S throttle · A/D turn · ↑/↓ pitch'
        : game.mode === 'foot'
          ? 'WASD walk'
          : 'WASD drive') +
      (game.mode === 'foot' ? '' : ' · Space brake') +
      ' · Mouse look · V view · R reset · Esc pause';
    labels.location.textContent =
      p.z > -42 ? 'Town centre' : p.z > -151 ? 'Muddy trail' : 'Airfield';
    const heading = ((Math.round((-p.yaw * 180) / Math.PI) % 360) + 360) % 360;
    map.setAttribute(
      'aria-label',
      'Local map, east ' +
        Math.round(p.x) +
        ' m, north ' +
        Math.round(-p.z) +
        ' m, heading ' +
        heading +
        '°',
    );
    ctx.fillStyle = '#354d3e';
    ctx.fillRect(0, 0, 180, 130);
    const scale = flying ? 0.22 : 0.85;
    ctx.save();
    ctx.translate(90, 65);
    ctx.scale(scale, scale);
    ctx.translate(-p.x, -p.z);
    ctx.strokeStyle = '#b9bba3';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (const x of [-68, 0, 68]) {
      ctx.moveTo(x, -42);
      ctx.lineTo(x, 66);
    }
    for (const z of [-32, 26, 62]) {
      ctx.moveTo(-75, z);
      ctx.lineTo(75, z);
    }
    ctx.stroke();
    ctx.strokeStyle = '#ba9064';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let z = -42; z >= -163; z -= 2) ctx.lineTo(trailCenter(z), z);
    ctx.lineTo(15, -163);
    ctx.stroke();
    ctx.fillStyle = '#99a4a2';
    ctx.fillRect(6, -580, 18, 430);
    if (game.mode === 'pickup') {
      ctx.fillStyle = '#ffe68e';
      ctx.fillRect(-8, gateZ[game.nextGate] - 1, 16, 2);
    }
    for (const { id: mode, model } of game.vehicles) {
      const b = game.bodies[mode];
      ctx.fillStyle =
        mode === 'maluch'
          ? '#9ed755'
          : mode === 'pickup'
            ? '#f5a551'
            : models[model].wingspan
              ? '#f6efe5'
              : '#bbd6e1';
      ctx.beginPath();
      ctx.arc(b.x, b.z, 3 / scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(90, 65);
    ctx.rotate(-p.yaw);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.font = 'bold 11px system-ui';
    ctx.fillText('N', 8, 14);
  };
}
