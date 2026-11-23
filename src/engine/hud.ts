import { gateZ, Simulation, type Mode } from '../gameplay/simulation';
import { trailCenter } from '../world/scenery';
const names: Record<Mode, string> = {
  foot: 'On foot',
  maluch: 'Fiat 126p · Maluch',
  pickup: 'Trail pickup',
  plane: 'Light aircraft',
};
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
  const ctx = (document.getElementById('map') as HTMLCanvasElement).getContext('2d')!;
  return () => {
    const p = game.active;
    const target = game.nearby();
    const flying = game.mode === 'plane';
    labels.view.textContent = game.firstPerson ? 'First person' : 'Third person';
    labels.mode.textContent = names[game.mode];
    labels.activity.textContent = flying
      ? 'Airfield'
      : game.mode === 'pickup'
        ? 'Muddy time trial'
        : 'Free roam';
    let instruction: string;
    if (flying) {
      instruction = 'Take off at 24 m/s · Hold ↑';
      if (game.airborne) instruction = 'Circle town and return to the runway';
      if (game.landed) instruction = 'Brake to a stop';
      if (game.complete) instruction = 'Landing complete';
      if (game.crashed) instruction = 'Press R to reset';
    } else if (game.mode === 'pickup') {
      instruction = game.result === null ? 'Cross the start gate' : 'Finished · ' + time(game.result);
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
    const destination = guideToPlane ? game.bodies.plane : game.bodies.pickup;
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
        (flying ? 'Runway' : guideToPlane ? 'Aircraft' : 'Pickup') + ' · ' + distance + ' m ' + compass;
    labels.speed.textContent = flying
      ? Math.round(p.speed) + ' m/s'
      : game.mode === 'foot'
        ? 'Walking'
        : Math.round(Math.abs(p.speed) * 3.6) + ' km/h';
    labels.details.textContent = flying
      ? Math.round(p.y) + ' m altitude · ' + Math.round(game.throttle * 100) + '% throttle'
      : game.mode === 'foot'
        ? 'Town & airfield'
        : game.surface;
    labels.prompt.textContent =
      game.mode === 'foot'
        ? target
          ? 'E · Enter ' + names[target]
          : ''
        : game.crashed
          ? 'R · Reset aircraft'
          : Math.abs(p.speed) <= 0.5 && !game.airborne
            ? 'E · Exit ' + names[game.mode]
            : '';
    labels.keys.textContent =
      (flying
        ? 'W/S throttle · A/D turn · ↑/↓ pitch'
        : game.mode === 'foot'
          ? 'WASD walk'
          : 'WASD drive') +
      (game.mode === 'foot' ? '' : ' · Space brake') +
      ' · Mouse look · V view · R reset · Esc pause';
    labels.location.textContent = p.z > -42 ? 'Town centre' : p.z > -151 ? 'Muddy trail' : 'Airfield';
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
    for (const mode of ['maluch', 'pickup', 'plane'] as const) {
      const b = game.bodies[mode];
      ctx.fillStyle = mode === 'maluch' ? '#9ed755' : mode === 'pickup' ? '#f5a551' : '#f6efe5';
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
