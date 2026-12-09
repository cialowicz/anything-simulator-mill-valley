// A development page for listening to the storm's sounds together at chosen levels
// (specs/10-sound.md#sound-lab): rain and wind, thunder at any distance with its flash and delay,
// the island storm's lightning as it rolls in, and the T. rex. It drives the game's own
// SoundSystem, so what plays here is what plays in the game.
import { thunderMix } from './audio/events';
import { cabinOf, openAir, silentState, type Cabin } from './audio/mix';
import { rainWind } from './audio/rain-dsp';
import { stormSamples } from './audio/samples';
import { SoundSystem } from './audio/sound';
import { rainInWind } from './gameplay/graphics';
import { gustAt } from './gameplay/sailing-wind';
import { stormRules } from './gameplay/storm';
import type { VehicleSpec } from './gameplay/vehicles';
import type { DinoCall } from './gameplay/dinosaurs';

const audio = new SoundSystem();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (id: string) => Number($<HTMLInputElement>(id).value);
const checked = (id: string) => $<HTMLInputElement>(id).checked;

/** You stand at the origin, ears 1.7 m up, facing ahead (−z). */
const eye = { x: 0, y: 1.7, z: 0 };
const ahead = (d: number) => ({ x: 0, y: 0.5, z: -d });

const cabins: Record<string, Cabin> = {
  open: openAir,
  car: cabinOf({ kind: 'car', style: 'sedan' } as VehicleSpec),
  humvee: cabinOf({ kind: 'car', style: 'humvee' } as VehicleSpec),
  opencar: cabinOf({ kind: 'car', open: true } as VehicleSpec),
};

// Each slider shows its value.
for (const input of document.querySelectorAll<HTMLInputElement>('input[type=range]')) {
  const out = document.querySelector<HTMLOutputElement>(`output[for=${input.id}]`);
  const show = () => out && (out.value = input.value);
  input.addEventListener('input', show);
  show();
}

const log = (text: string) => {
  const box = $('logOut');
  const t = (performance.now() / 1000).toFixed(1).padStart(7);
  box.textContent = `${t}s  ${text}\n${box.textContent}`.split('\n').slice(0, 40).join('\n');
};

let started = false;
$('start').addEventListener('click', () => {
  audio.start();
  started = true;
  $('start').textContent = 'Audio on';
  $('start').classList.add('on');
});

const flash = (glow: number) => {
  const el = $('flash');
  el.style.transition = 'none';
  el.style.opacity = String(0.85 * glow);
  requestAnimationFrame(() => {
    el.style.transition = 'opacity 0.35s ease-out';
    el.style.opacity = '0';
  });
};

/** A strike `distance` m off: the flash, and its thunder now or after the sound's travel. */
const strike = (distance: number, glow = 1, delayed = checked('delay')) => {
  if (!started) return log('Press "Start audio" first.');
  const bearing = (Math.random() - 0.5) * 2.4;
  const wait = delayed ? distance / stormRules.sound : 0;
  flash(glow);
  const m = thunderMix(distance);
  log(`strike ${distance.toFixed(0)} m → ${m.sample}, ${(20 * Math.log10(m.level)).toFixed(1)} dB, low-pass ${m.cutoff.toFixed(0)} Hz, echo ${(m.echo * 100).toFixed(0)}%, heard after ${wait.toFixed(1)} s`);
  setTimeout(() => audio.thunder(distance, bearing), wait * 1000);
};

const showThunder = () => {
  const d = num('dist');
  const m = thunderMix(d);
  $('thunderOut').textContent =
    `${d} m: ${m.sample}, its recording played at ${stormSamples[m.sample].loudness} LUFS\n` +
    `level ${m.level.toFixed(2)} (${(20 * Math.log10(m.level)).toFixed(1)} dB)   low-pass ${m.cutoff.toFixed(0)} Hz   echo ${(m.echo * 100).toFixed(0)}%\n` +
    `flash to thunder ${(d / stormRules.sound).toFixed(1)} s`;
};
$('dist').addEventListener('input', showThunder);
showThunder();
$('strike').addEventListener('click', () => strike(num('dist')));
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-strike]')) b.addEventListener('click', () => strike(Number(b.dataset.strike)));

// The island storm's lightning: each kind it has reached by the chosen stage, as often and as far off as in the game.
const tiers = stormRules.lightning;
const tierSelect = $<HTMLSelectElement>('tier');
const names = ['Far over the bay (tour sets off)', 'After the first stop', 'After the second stop', 'Third stop, storm breaks', 'Crossing', 'Height: generator and escape'];
tiers.forEach((t, i) => tierSelect.add(new Option(`${names[i] ?? `Stage ${i + 1}`}: ${t.distance[0]}–${t.distance[1]} m, every ~${t.every} s`, String(i))));
tierSelect.value = String(tiers.length - 1);
let storming = false;
const next: number[] = tiers.map(() => 0);
const schedule = (i: number, now: number) => (next[i] = now + tiers[i].every - tiers[i].within / 2 + Math.random() * tiers[i].within);
$('storm').addEventListener('click', () => {
  storming = !storming;
  $('storm').textContent = storming ? 'Stop storm' : 'Run storm';
  $('storm').classList.toggle('on', storming);
  const now = performance.now() / 1000;
  // The first strikes come soon, not a whole interval in.
  tiers.forEach((t, i) => (next[i] = now + 1 + Math.random() * Math.min(6, t.every / 2)));
});

// The T. rex: one call or footfall at the chosen distance ahead, or footfalls at its walk and its run.
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-rex]'))
  b.addEventListener('click', () => {
    if (!started) return log('Press "Start audio" first.');
    const what = b.dataset.rex as DinoCall['what'];
    audio.dino(what, ahead(num('rexDist')), Math.floor(Math.random() * 1000), 'rex');
    log(`T. rex ${what} at ${num('rexDist')} m`);
  });
/** Steps a minute: a heavy walk, and flat out (specs/45-mesozoic-mountain.md#footfalls). */
const gaits = { walk: 40, run: 85 };
let gait: keyof typeof gaits | null = null;
let nextStep = 0;
for (const g of ['walk', 'run'] as const)
  $(g).addEventListener('click', () => {
    gait = gait === g ? null : g;
    $('walk').classList.toggle('on', gait === 'walk');
    $('run').classList.toggle('on', gait === 'run');
    nextStep = 0;
  });

const presets: Record<string, { rain: number; wind: number }> = {
  calm: { rain: 0, wind: 0 },
  shower: { rain: 0.4, wind: 4 },
  tour: { rain: 0.35, wind: 11 },
  storm: { rain: 1, wind: stormRules.wind },
};
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]'))
  b.addEventListener('click', () => {
    const p = presets[b.dataset.preset!];
    for (const [id, v] of [
      ['rain', p.rain],
      ['wind', p.wind],
    ] as const) {
      const input = $<HTMLInputElement>(id);
      input.value = String(v);
      input.dispatchEvent(new Event('input'));
    }
  });

const frame = () => {
  requestAnimationFrame(frame);
  const now = performance.now() / 1000;
  audio.volume = num('volume');
  const cabin = cabins[$<HTMLSelectElement>('cabin').value] ?? openAir;
  const wind = num('wind');
  const gust = checked('gusts') ? gustAt(now) : 1;
  const rain = rainInWind(num('rain'), wind, 0, gust).amount;
  const roof = checked('roof') || cabin !== openAir;
  $('rainOut').textContent =
    `falling now ${(rain * 100).toFixed(0)}% of ${(num('rain') * 100).toFixed(0)}%   gust ${gust >= 0 ? '+' : ''}${gust.toFixed(2)}\n` + `wind noise ${(rainWind(wind) * 100).toFixed(0)}%   ${roof ? 'on the roof' : 'all around'}`;
  if (!started) return;
  audio.listen(eye, { x: 0, y: 0, z: -1 });
  audio.echo({ street: 0, canyon: num('echo') });
  audio.surroundings(rain, false, rainWind(wind), roof);
  audio.update({ ...silentState, mode: cabin === openAir ? 'foot' : 'car', surroundings: { daylight: 0.15, rain, town: 0, coast: 0, cabin, height: 1.7, underwater: false } });
  if (storming) {
    const top = Number(tierSelect.value);
    for (let i = 0; i <= top; i++) {
      if (now < next[i]) continue;
      const [lo, hi] = tiers[i].distance;
      strike(lo + Math.random() * (hi - lo), tiers[i].glow, true);
      schedule(i, now);
    }
  }
  if (gait && now >= nextStep) {
    audio.dino('step', ahead(num('rexDist')), Math.floor(Math.random() * 1000), 'rex');
    nextStep = now + 60 / gaits[gait];
  }
};
frame();
