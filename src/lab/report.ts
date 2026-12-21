// The dynamics lab's report page (specs/67-dynamics-lab.md#running-it): one self-contained HTML
// file, its charts drawn in the browser from the figures embedded in it.
import type { benchVehicle } from './bench';

export type BenchResult = ReturnType<typeof benchVehicle>;

type Mode = BenchResult['physical'];

/** The figures the page draws, per mode: small enough to embed. */
function view(m: Mode) {
  const f = m.figures;
  const trails = f.trails ?? [];
  return {
    skidpad: f.skidpad,
    fullLock: f.fullLock,
    rating: f.rating,
    gradient: f.gradient,
    sideslip: f.sideslipGradient,
    limit: f.limitAxle,
    yawGain: f.yawGain,
    response: f.responseTime,
    overshoot: f.overshoot,
    powerOn: f.turns.powerOn.balanceShift,
    liftOff: f.turns.liftOff.balanceShift,
    brake: f.turns.brakeLight.balanceShift,
    lane: f.lane.kmh,
    spins: trails.length ? trails.filter((t) => (t.maxBeta ?? 0) > 30).length : null,
    runs: trails.length,
    sliding: trails.length ? Math.round(trails.reduce((s, t) => s + (t.sliding ?? 0), 0) * 10) / 10 : null,
    air: trails.length ? Math.round(trails.reduce((s, t) => s + (t.airTime ?? 0), 0) * 10) / 10 : null,
    /** Lateral g and front-minus-rear slip, degrees, every 0.5 s round the circle, after its first 2 s of settling. */
    curve: m.traces.circle.filter((_, i) => i >= 8 && i % 2 === 0).map((r) => [r[0], r[1]]),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const fmt = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(3));
function fleetRows(results: BenchResult[], raw: boolean) {
  const number = (v: number | null) => v == null ? 'Failed' : v.toFixed(2);
  return results.map(({ name, physical, physicalRaw }) => {
    const run = (raw ? physicalRaw : physical).figures.fleet;
    if (!run) return '';
    return `<tr><td>${esc(name)}</td><td>0–${run.launchMph}</td><td>${number(run.seconds)}</td>
      <td>${run.brakeMph}–0</td><td>${number(run.meters)}</td><td>${number(run.peakSlip)}</td>
      <td>${number(run.exitSlip)}</td><td>${number(run.turn.mph)}</td><td>${number(run.turn.radius)}</td></tr>`;
  }).join('');
}

function comparisons(results: BenchResult[]) {
  return results
    .map(({ calibration: c, name, physical, physicalRaw }) => {
      if (!c) return '';
      const { source: s } = c.enabled;
      const link = (ref: typeof s | typeof s.static) => `<a href="${esc(ref.url)}">${ref.year} ${esc(ref.trim)}</a>`;
      const rows = Object.entries(c.enabled.metrics)
        .map(([label, metric]) => {
          const cells = (m: typeof metric) =>
            `<td>${fmt(m.value)}</td><td>${m.difference && m.difference > 0 ? '+' : ''}${fmt(m.difference)}</td><td class="${m.status === 'review' ? 'hot' : ''}">${m.status}</td>`;
          return `<tr><td>${label}</td><td>${fmt(metric.reference)}</td>${cells(metric)}${cells(c.disabled.metrics[label as keyof typeof c.disabled.metrics])}</tr>`;
        })
        .join('');
      const changes = [
        ['liftOff', 'Lift'],
        ['powerOn', 'Full throttle'],
        ['brakeLight', '40% brake'],
        ['brakeFull', 'Full brake'],
      ];
      const pedals = [physical, physicalRaw]
        .map(({ figures }, i) =>
          changes
            .map(([key, label]) => {
              const t = figures.turns[key];
              return `<tr><td>${label}</td><td>${i ? 'Disabled' : 'Enabled'}</td><td>${t.settled ? fmt(t.pathCurvatureRatio) : 'unsettled'}</td>
            <td>${fmt(t.exitSpeed)}</td><td>${fmt(t.maxBeta)}</td></tr>`;
            })
            .join(''),
        )
        .join('');
      const turns = Object.values(c)
        .flatMap(({ turns }, i) => (turns ?? []).map((t) =>
          `<tr><td>${i ? 'Disabled' : 'Enabled'}</td><td>${t.targetMph}</td><td>${fmt(t.mph)}</td><td>${fmt(t.radius)}</td><td>${fmt(t.entryDegrees)}</td><td>${fmt(t.peakSlip)}</td></tr>`,
        ))
        .join('');
      const details = Object.entries(c)
        .map(([mode, { measured: m, radiusAt50Mph: r }]) => {
          const lap = (a: typeof m.pad.left) => (a ? `${fmt(a.seconds)} s (${fmt(a.g)} g${a.limited ? ', search limit' : ''})` : 'failed');
          return `<li>Aids ${mode}. Standing / 1 ft / 3 mph in seconds &nbsp; ${fmt(m.launch?.standing)} / ${fmt(m.launch?.foot)} / ${fmt(m.launch?.threeMph)}.
        Left ${lap(m.pad.left)}, right ${lap(m.pad.right)}. Estimated radius at 50 mph &nbsp; ${fmt(r.game)} m vs ${fmt(r.reference)} m.</li>`;
        })
        .join('');
      return `<article><h3>${esc(name)}</h3><p>Car and Driver · ${link(s)} · ${s.rollout === 'foot' ? '1 ft' : '3 mph'} rollout. ${esc(s.conditions)} Static data · ${link(s.static)}.</p>
      <div class="scroll"><table><thead><tr><th>Measure</th><th>Reference</th><th>Enabled</th><th>Δ</th><th>Status</th><th>Disabled</th><th>Δ</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody></table></div><ul class="note">${details}</ul>
      ${turns ? `<h4>Full steering at matched speeds</h4>
      <p class="note">Hold full right for four seconds. Turn-in is the change in travel direction in the first half-second. Speed and path radius are measured in the fourth second. With aids off, full lock can push the front tires past peak grip.</p>
      <div class="scroll"><table class="radii"><thead><tr><th>Aids</th><th>Target mph</th><th>Actual mph</th><th>Radius m</th><th>Turn-in °</th><th>Peak sideslip °</th></tr></thead>
      <tbody>${turns}</tbody></table></div>` : ''}
      <details><summary>Held steering · ${fmt(physical.figures.turns.liftOff.g)} g entry</summary>
      <div class="scroll"><table class="pedals"><thead><tr><th>Pedal</th><th>Aids</th><th>Curvature ratio</th><th>Speed m/s</th><th>Peak sideslip °</th></tr></thead>
      <tbody>${pedals}</tbody></table></div></details></article>`;
    })
    .join('');
}

function bikeRuns(results: BenchResult[]) {
  return results
    .map(({ name, physical, physicalRaw }) => {
      const trials = [physical, physicalRaw].map((m) => m.figures.trails);
      if (trials[0][0]?.edge == null) return '';
      const clean = trials.map((runs) => runs.filter((t) => t.clean).length);
      const rows = trials
        .map((runs, i) =>
          runs
            .map(
              (t) => `<tr><td>${esc(t.label)}</td><td>${i ? 'Off' : 'On'}</td><td>${t.speed}</td><td>${fmt(t.elapsed)}</td>
      <td>${fmt(t.meanSpeed)}</td><td>${fmt(t.progress)}</td><td>${fmt(t.drift)}</td><td>${fmt(t.maxBeta)}</td><td>${fmt(t.sliding)}</td>
      <td class="${t.clean ? '' : 'hot'}">${t.clean ? 'clean' : (t.maxBeta ?? 0) > 30 ? 'spin' : (t.drift ?? 0) > 6 ? 'off line' : !t.finished ? 'timeout' : 'slow'}</td></tr>`,
            )
            .join(''),
        )
        .join('');
      return `<details><summary>${esc(name)} · ${clean[0]} / 12 enabled · ${clean[1]} / 12 disabled</summary>
      <div class="scroll"><table><thead><tr><th>Route</th><th>Aids</th><th>Target m/s</th><th>Time s</th><th>Mean m/s</th><th>Progress m/s</th><th>Drift m</th><th>Peak slip °</th><th>Over 5° s</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
    })
    .join('');
}

export function renderReport(results: BenchResult[], descents: { label: string }[] = [], date = '') {
  const data = results.map((r) => ({
    key: r.key,
    name: r.name,
    group: r.group,
    drive: r.drive,
    spec: r.spec,
    physTextbook: r.physicalTextbook,
    phys: view(r.physical),
    physRaw: view(r.physicalRaw),
  }));
  // Embedded as JSON inside a script: keep "</" from closing it.
  const json = JSON.stringify(data).replace(/<\//g, '<\\/');
  const trails = descents.map((d) => `<li>${esc(d.label)}</li>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vehicle dynamics lab</title>
<meta name="description" content="Driving dynamics measured with and without driving aids across the fleet.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@700&family=Red+Hat+Text:wght@400;600&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f5f8,#070f26);--panel:light-dark(#fff,#0d1a3a);--ink:light-dark(#141a2a,#eef1f7);--soft:light-dark(#5b6478,#a3adc4);--rule:light-dark(#dde1ea,#22325a);--band:#0b1f4b;--hot:#e0115f;
--s1:light-dark(#257de0,#338ced);--s2:light-dark(#f47230,#e76624);--s3:light-dark(#00b894,#00a888)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:72px}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Red Hat Text",system-ui,sans-serif;overflow-x:clip}
h1,h2{font-family:"Red Hat Display",system-ui,sans-serif;line-height:1.05;margin:0 0 .4em}
h1{font-size:clamp(32px,5vw,52px);color:#fff;max-width:20ch}
h2{font-size:clamp(22px,3vw,30px)}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px)}
.top{background:var(--band);color:#dfe6f5}
.top p{max-width:68ch}
.wrap{max-width:1240px;margin:0 auto}
.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px;margin-top:24px}
.fig{background:rgba(255,255,255,.07);padding:14px 16px;border-radius:6px}
.fig b{display:block;font:700 clamp(28px,4vw,40px)/1.1 "Red Hat Display",sans-serif;color:#fff}
.fig b em{font-style:normal;color:#ff6b9d}
.fig span{font-size:14px}
nav{display:flex;gap:16px;overflow-x:auto;padding:10px max(5vw,16px);background:var(--panel);border-bottom:1px solid var(--rule);font-size:15px;white-space:nowrap}
nav a{color:var(--ink);flex:none}
section{background:var(--panel);margin:16px auto;max-width:1240px;padding:clamp(18px,3vw,32px);border-radius:8px}
section>p,li{max-width:72ch}
.note{color:var(--soft);font-size:14px}
.legend{display:flex;flex-wrap:wrap;gap:16px;font-size:14px;color:var(--soft);margin:8px 0}
.legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
.legend .tick{width:2px;height:12px;border-radius:0;background:var(--ink)}
svg{display:block;width:100%;overflow:visible}
svg text{fill:var(--soft);font:13px "Red Hat Text",sans-serif}
svg .name{fill:var(--ink)}
svg .grp{fill:var(--ink);font-weight:600}
svg line.grid{stroke:var(--rule)}
svg line.zero{stroke:var(--soft)}
.multi{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:16px}
.multi h3{font-size:15px;margin:0 0 4px}
.scroll{overflow-x:auto}
summary{cursor:pointer;padding:8px 0;font-weight:600}
table{border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
th,td{padding:5px 8px;border-bottom:1px solid var(--rule);text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left;position:sticky;left:0;background:var(--panel)}
th{font-weight:600;vertical-align:bottom}
#tip{position:fixed;pointer-events:none;background:var(--ink);color:var(--panel);padding:6px 9px;border-radius:5px;font-size:13px;opacity:0;max-width:260px}
.hot{color:var(--hot);font-weight:600}
</style>
</head>
<body>
<div class="band top"><div class="wrap">
<h1>Vehicle dynamics lab</h1>
<p>Every wheeled vehicle, driven through the same test-track maneuvers by the same scripted driver. <b>Physical</b> is the standard model for cars and bikes, with tire grip that falls off with load, drive and brake force that take cornering grip, realistic inertia, and light aids that can be turned off. Choose <b>Settings → Driving Model</b> to drive it: Realistic has the aids on and Realistic (No Aids) has them off. The Default model isn’t measured here. ${date ? `Run of ${esc(date)}.` : ''}</p>
<div class="figs" id="figs"></div>
</div></div>
<nav class="scroll"><a href="#findings">Findings</a><a href="#fleet">Fleet</a><a href="#road-tests">Road tests</a><a href="#balance">Balance</a><a href="#curves">Balance curves</a><a href="#power">Power and lift</a><a href="#limit">The limit</a><a href="#response">Response</a><a href="#trails">Real trails</a><a href="#lane">Lane change</a><a href="#table">All figures</a><a href="#method">Method</a></nav>

<section id="findings">
<h2>How the vehicles handle</h2>
<ol>
<li><b>Weight distribution sets the balance.</b> A tire grips less per newton the more it carries, and the steering's give softens the front. So a nose-heavy car understeers and a tail-heavy one oversteers, with nothing set per drivetrain. The front-drive cars (55–60% on the front) sit at 1.2–1.7°/g with aids off. The near 50/50 sports car and Nightcar sit near neutral, and the rear-engined Maluch (38/62) oversteers a little. Every road car's balance matches the textbook formula from its own weight split.</li>
<li><b>Rear drive and front drive respond differently to power.</b> At 60% of the assisted skidpad limit the front-drive cars run wider on full throttle. The coupe, police cruiser, sports car, Nightcar and Formula 88 tighten their line and can slide under power.</li>
<li><b>All-wheel drive shares grip between the axles.</b> The torque split starts at the static axle loads. Under power the RS Tron shifts up to four percentage points forward and the Webcar six. The RS Wagon shifts up to four points rearward as it loads the back tires. Steering no longer releases the launch limit. In the RS Wagon, moving weight forward still takes it from oversteer at 40% front to understeer at 60%.</li>
<li><b>The driver chooses the steering direction.</b> The aids can unwind to center. At full lock they check the rear axle so the natural arc of a tight turn does not trigger a power cut. They ease steering as the rear tires approach peak slip and use power cuts and outside-front braking in proportion to the slide. The handbrake gives the driver direct steering control.</li>
<li><b>Small corrections settle sooner.</b> At speed, a brief key press asks for less steering and release unwinds it faster. Lateral drag behind the center of mass helps the car settle with or without aids.</li>
<li><b>Braking leaves room to turn.</b> As a tire scrubs sideways, the longitudinal force it can transmit drops. In powerful rear-drive road cars, the trail-braking aid also eases heavy pedal pressure as you steer into a bend.</li>
<li><b>Bikes brake according to tire load.</b> Each wheel now brakes in proportion to the weight it carries. The rider absorbs pitch under braking and rotation on uneven landings.</li>
<li><b>Road tests</b> compare three cars with published results. The full-lap figures below use separate left and right runs.</li>
</ol>
</section>

<section id="fleet">
<h2>Launch, braking and corner exits</h2>
<p>Physical handling on dry pavement. Each vehicle starts from rest. The 40 mph launches for heavy vehicles and 20 mph launch for the tractor measure acceleration. On level pavement the city bus reaches 70 mph, the school bus and pumper 65, the snowplow and wildland engine 60, and the tractor 30. The brake test starts at the indicated speed with a fresh car.</p>
<p class="note">For the slide, enter at 30 mph (tractor 20), hold full right and full power for 1.5 s, then release both for 1.5 s. Exit slip is the largest sideslip in the final quarter second. A separate full-lock turn targets the braking entry speed. Read the fourth-second radius alongside the actual speed.</p>
${[false, true].map(raw => `<details${raw ? '' : ' open'}><summary>${raw ? 'Realistic (No Aids)' : 'Realistic'}</summary>
<div class="scroll"><table><thead><tr><th>Vehicle</th><th>Launch mph</th><th>Time s</th><th>Brake mph</th><th>Stop m</th><th>Slide °</th><th>Exit slip °</th><th>Turn mph</th><th>Radius m</th></tr></thead>
<tbody>${fleetRows(results, raw)}</tbody></table></div></details>`).join('')}
</section>
<section id="road-tests">
<h2>Three road tests with both aid settings</h2>
<p>Differences are game minus reference. The 300 ft figure averages two timed laps, one per direction, after a settling lap each. The radius estimates assume the same lateral acceleration at 50 mph. They illustrate what matching the published grip would mean for steering.</p>
<p class="note">Review thresholds are 5% in mass, 3 percentage points in front load, 0.05 m in CG height, 0.4 s in acceleration, 10% in braking and 0.05 g on the circle. Missing means no matching reference. Failed means the simulation did not complete a test.</p>
<p>Expand each held-steering test to see how the line changes one second after a pedal change. Curvature is the change in travel direction per metre. A ratio above 1 means a tighter turn. Speed is measured along the car and peak sideslip covers the first second.</p>
${comparisons(results)}
</section>
<section id="balance">
<h2>Understeer now follows the weight on the front</h2>
<p>Understeer gradient: how much more front slip than rear slip a car needs per g of cornering, measured on a 45.7 m skidpad (ISO 4138). Positive is understeer. The tick is physical handling's textbook prediction from the car's own weight split.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span><span><i class="tick"></i>Physical, textbook</span></div>
<svg id="c-balance"></svg>
<h2 style="margin-top:28px">Sideslip per g</h2>
<p>Degrees of tail-out attitude per g on the skidpad.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<svg id="c-sideslip"></svg>
</section>

<section id="curves">
<h2>Balance from gentle to the limit</h2>
<p>Front-minus-rear slip (degrees) against lateral g round the skidpad. A rising line is understeer, a falling one oversteer.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<div class="multi" id="c-curves"></div>
</section>

<section id="power">
<h2>Power on in a turn: rear drive steps out</h2>
<p>On the skidpad at 60% of the assisted limit, steering frozen, throttle floored. The change in front-minus-rear slip 1 s later, beyond what the change in cornering force explains (ISO 9816 method). Positive: the nose runs wide. Negative: the tail steps out.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<svg id="c-power"></svg>
<h2 style="margin-top:28px">Lift-off tucks nearly every car in</h2>
<p>The same start, throttle shut.</p>
<svg id="c-lift"></svg>
</section>

<section id="limit">
<h2>The limit: the tires, with the aids barely holding it back</h2>
<p>Skidpad g measures the hardest steady cornering the driver held on the circle.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<svg id="c-limit"></svg>
</section>

<section id="response">
<h2>The cars answer the wheel quicker</h2>
<p>Step steer at 80 km/h (ISO 7401) to 0.4 g: time from the front wheels reaching half their angle to the yaw rate reaching 90% of its steady value.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<svg id="c-response"></svg>
</section>

<section id="trails">
<h2>Bikes on steep descents</h2>
<p>The driver follows each 150 m route at 8 and 12 m/s for a total of 12 runs. A spin is sideslip past 30°. Heavy trucks, the snowmobile and the Formula car stay off the trails.</p>
<ul class="note">${trails}</ul>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<svg id="c-trails"></svg>
<p>Clean rides finish within 3 m, stay within 6 m of the line, avoid spins and average at least 80% of target speed along the route. Expand each bike for every run.</p>
${bikeRuns(results)}
</section>

<section id="lane">
<h2>Lane change: the fastest clean pass</h2>
<p>ISO 3888-2 cones set for each vehicle's width, throttle released at the entrance. The lab's driver tries nine lines and lookaheads at each speed. It's no test driver, so compare vehicles with each other, not with published elk-test speeds. Trucks and buses don't fit the cones.</p>
<div class="legend"><span><i style="background:var(--s2)"></i>Aids enabled</span><span><i style="background:var(--s3)"></i>Aids disabled</span></div>
<svg id="c-lane"></svg>
</section>

<section id="table">
<h2>All figures</h2>
<p class="note">P and PR show physical handling with aids enabled and disabled respectively. Gradients in °/g, full lock in g at 80 km/h or 75% of top speed if lower, response in s, shifts in degrees, lane change in km/h, trail spins out of 12.</p>
<div class="scroll"><table id="t"></table></div>
</section>

<section id="method">
<h2>How it was measured</h2>
<ul>
<li>The bench is <code>src/lab/</code>. It runs the real <code>Car</code> with a scripted driver: a pure-pursuit path follower and a speed hold. The full run is <code>npm run lab</code> (about two minutes); its figures are in <code>docs/dynamics-lab/results.json</code>.</li>
<li>Each tire's nominal load is a quarter of the vehicle's weight. Grip per newton falls 12% per nominal load over it, and cornering stiffness 35%. The steered axle's stiffness is 90% of the tire's own (steering compliance). Drive and brake force share the tire along a friction ellipse. Yaw inertia is 0.9 × mass × the product of the CG's distances to the axles.</li>
<li>Peak power rises 15% above rated-speed power, or 25% in the hatchback and off-roader. First gear limits the pull at low speeds. Trail vehicles can use a shorter ratio uphill. Each wheel uses its own patch of dirt, grass, sand or mud and the vehicle’s tread rating.</li>
<li>No aids turns off the steering aid, stability control, traction control, trail braking and the mountain bike's trail aids. ABS and the launch limit stay, because they're part of the car.</li>
<li>Bicycles and the tractor are too slow for the 45.7 m skidpad, so they use a 12 m circle. The tank steers its tracks and is left out. The snowmobile runs on packed snow.</li>
<li>Road tests compare selected vehicles against the linked published measurements. The test suite checks both aid settings against a separate saved baseline.</li>
</ul>
</section>
<div id="tip"></div>
<script id="data" type="application/json">${json}</script>
<script>
{
const D = JSON.parse(document.getElementById('data').textContent);
const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
// A true minus sign, and no "-0.0".
const fmt = (x, d = 2) => {
  if (x === null || x === undefined || Number.isNaN(x)) return '–';
  const t = (+x).toFixed(d);
  return +t === 0 ? t.replace('-', '') : t.replace('-', '\u2212');
};
const order = ['road', 'performance', 'off-road', 'heavy', 'motorcycle', 'bicycle', 'snow'];
const groupName = { road: 'Road cars', performance: 'Performance', 'off-road': 'Off-road', heavy: 'Trucks and buses', motorcycle: 'Motorcycles', bicycle: 'Bicycles', snow: 'Snow' };
const driveName = { front: 'front drive', rear: 'rear drive', all: 'all-wheel drive' };
const sorted = [...D].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));

// Key figures in the title band.
const cars = D.filter((v) => ['road', 'performance', 'off-road'].includes(v.group));
const span = (vs, f, d = 1) => { const xs = vs.map(f).filter((x) => x !== null && Number.isFinite(x)); const lo = Math.min(...xs), hi = Math.max(...xs); const a = fmt(lo, d); return a + (a.startsWith('\u2212') ? ' to ' : '–') + fmt(hi, d); };
const median = (xs) => { const a = xs.filter((x) => x !== null && Number.isFinite(x)).sort((p, q) => p - q); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; };
const fwd = cars.filter((v) => v.drive === 'front');
const rwd = cars.filter((v) => v.drive === 'rear' && v.spec.power / v.spec.mass > 90);
document.getElementById('figs').innerHTML = [
  ['<em>' + span(fwd, (v) => v.physRaw.gradient) + '</em>°/g', 'front-drive understeer'],
  [span(rwd, (v) => v.phys.powerOn) + '°', 'balance shift on full throttle mid-corner in the powerful rear-drive cars'],
  [fmt(median(cars.map((v) => v.phys.response)), 2) + ' s', 'median steering response of the cars'],
].map(([b, s]) => '<div class="fig"><b>' + b + '</b><span>' + s + '</span></div>').join('');

const tip = document.getElementById('tip');
addEventListener('pointermove', (e) => {
  const t = e.target.closest && e.target.closest('[data-tip]');
  if (!t) { tip.style.opacity = 0; return; }
  tip.innerHTML = t.dataset.tip;
  tip.style.opacity = 1;
  const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
  tip.style.left = x + 'px';
  tip.style.top = e.clientY + 14 + 'px';
});

function el(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}
function ticks(a, b, n) {
  const step = Math.pow(10, Math.floor(Math.log10((b - a) / n)));
  const s = [1, 2, 5, 10].map((m) => m * step).find((m) => (b - a) / m <= n) || step * 10;
  const out = [];
  for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) out.push(+v.toFixed(6));
  return out;
}

// A dot plot: one row per vehicle, grouped; series are [label, colour, value(v)], ref an optional tick.
function dots(id, rows, series, opts = {}) {
  const svg = document.getElementById(id);
  const draw = () => {
    svg.innerHTML = '';
    const W = svg.clientWidth || 600, left = Math.min(150, W * 0.36), right = 14, rowH = 22, top = 22;
    const groups = [];
    for (const v of rows) {
      const g = groups.find((x) => x.name === v.group);
      if (g) g.rows.push(v); else groups.push({ name: v.group, rows: [v] });
    }
    const all = rows.flatMap((v) => series.map((s) => s[2](v)).concat(opts.ref ? [opts.ref(v)] : [])).filter((x) => x !== null && x !== undefined && Number.isFinite(x));
    let a = Math.min(...all, opts.zero ? 0 : Infinity), b = Math.max(...all, opts.zero ? 0 : -Infinity);
    if (opts.min !== undefined) a = Math.min(a, opts.min);
    const pad = (b - a) * 0.04 || 1; a -= pad; b += pad;
    const X = (x) => left + ((x - a) / (b - a)) * (W - left - right);
    const H = top + groups.reduce((s, g) => s + (g.rows.length + 1) * rowH, 0) + 6;
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    for (const t of ticks(a, b, Math.max(3, Math.floor((W - left) / 70)))) {
      el('line', { x1: X(t), x2: X(t), y1: top - 4, y2: H, class: t === 0 && opts.zero ? 'zero' : 'grid' }, svg);
      el('text', { x: X(t), y: 12, 'text-anchor': 'middle' }, svg).textContent = t + (opts.unit || '');
    }
    let y = top;
    for (const g of groups) {
      el('text', { x: 0, y: y + 15, class: 'grp' }, svg).textContent = groupName[g.name] || g.name;
      y += rowH;
      for (const v of g.rows) {
        const cy = y + rowH / 2;
        el('text', { x: 8, y: cy + 4, class: 'name' }, svg).textContent = v.name.length > 18 ? v.name.slice(0, 17) + '…' : v.name;
        el('line', { x1: left, x2: W - right, y1: cy, y2: cy, class: 'grid', 'stroke-dasharray': '1 4' }, svg);
        const parts = ['<b>' + esc(v.name) + '</b>, ' + driveName[v.drive]];
        if (opts.ref) {
          const r = opts.ref(v);
          if (r !== null && Number.isFinite(r)) {
            el('line', { x1: X(r), x2: X(r), y1: cy - 7, y2: cy + 7, stroke: 'currentColor', 'stroke-width': 2, style: 'color:var(--ink)' }, svg);
            parts.push(opts.refName + ': ' + fmt(r, opts.digits));
          }
        }
        // Several series sit a little apart in the row, so equal values never hide each other.
        for (const [i, [name, colour, f]] of series.entries()) {
          const x = f(v);
          if (x === null || x === undefined || !Number.isFinite(x)) continue;
          el('circle', { cx: X(x), cy: cy + (i - (series.length - 1) / 2) * 5, r: 5, fill: colour, stroke: 'var(--panel)', 'stroke-width': 2 }, svg);
          parts.push(name + ': ' + fmt(x, opts.digits) + (opts.unit || ''));
        }
        el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent', 'data-tip': parts.join('<br>') }, svg);
        y += rowH;
      }
    }
  };
  const ro = new ResizeObserver(draw);
  ro.observe(svg);
}

const P = 'var(--s2)', PR = 'var(--s3)';
const wheeled = sorted;
const byAids = (f) => [['Aids enabled', P, (v) => f(v.phys)], ['Aids disabled', PR, (v) => f(v.physRaw)]];
dots('c-balance', wheeled, byAids((m) => m.gradient), { ref: (v) => v.physTextbook, refName: 'Physical, textbook', unit: '°', zero: true });
dots('c-sideslip', wheeled, byAids((m) => m.sideslip), { unit: '°', zero: true });
const inTurns = wheeled.filter((v) => v.group !== 'bicycle');
dots('c-power', inTurns, byAids((m) => m.powerOn), { unit: '°', zero: true });
dots('c-lift', inTurns, byAids((m) => m.liftOff), { unit: '°', zero: true });
dots('c-limit', wheeled, byAids((m) => m.skidpad), { unit: ' g', zero: true });
dots('c-response', wheeled, byAids((m) => m.response), { unit: ' s', zero: true, digits: 3 });
dots('c-trails', wheeled.filter((v) => v.phys.runs), byAids((m) => m.spins), { zero: true, digits: 0 });
dots('c-lane', wheeled.filter((v) => v.phys.lane > 0 || v.physRaw.lane > 0), byAids((m) => m.lane), { digits: 0 });

// Balance curves, small multiples on one shared scale.
{
  const pick = ['sedan', 'maluch', 'coupe', 'sport', 'nightcar', 'rs6', 'offroad', 'pickup'];
  const vs = pick.map((k) => D.find((v) => v.key === k)).filter(Boolean);
  const pts = vs.flatMap((v) => [...v.phys.curve, ...v.physRaw.curve]);
  const xMax = Math.max(...pts.map((p) => p[0])), yMin = Math.min(0, ...pts.map((p) => p[1])), yMax = Math.max(...pts.map((p) => p[1]));
  const box = document.getElementById('c-curves');
  box.innerHTML = vs.map((v) => '<div><h3>' + esc(v.name) + ' <span class="note">' + driveName[v.drive] + '</span></h3><svg data-k="' + v.key + '"></svg></div>').join('');
  for (const svg of box.querySelectorAll('svg')) {
    const v = D.find((x) => x.key === svg.dataset.k);
    const draw = () => {
      svg.innerHTML = '';
      const W = svg.clientWidth || 260, H = 170, l = 34, b = 22, t = 8, r = 8;
      svg.setAttribute('height', H);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      const X = (x) => l + (x / xMax) * (W - l - r), Y = (y) => t + (1 - (y - yMin) / (yMax - yMin)) * (H - t - b);
      for (const g of ticks(0, xMax, 4)) { el('line', { x1: X(g), x2: X(g), y1: t, y2: H - b, class: 'grid' }, svg); el('text', { x: X(g), y: H - 6, 'text-anchor': 'middle' }, svg).textContent = g + ' g'; }
      for (const g of ticks(yMin, yMax, 4)) { el('line', { x1: l, x2: W - r, y1: Y(g), y2: Y(g), class: g === 0 ? 'zero' : 'grid' }, svg); el('text', { x: l - 4, y: Y(g) + 4, 'text-anchor': 'end' }, svg).textContent = g + '°'; }
      for (const [curve, colour, name] of [[v.physRaw.curve, PR, 'Physical, no aids'], [v.phys.curve, P, 'Physical']]) {
        const ok = curve.filter((p) => p[0] > 0.02);
        el('polyline', { points: ok.map((p) => X(p[0]) + ',' + Y(p[1])).join(' '), fill: 'none', stroke: colour, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
        const last = ok[ok.length - 1];
        if (last) el('circle', { cx: X(last[0]), cy: Y(last[1]), r: 4, fill: colour, 'data-tip': esc(v.name) + ', ' + name + ': ' + fmt(last[0]) + ' g at ' + fmt(last[1], 1) + '° front-minus-rear' }, svg);
      }
    };
    const ro = new ResizeObserver(draw);
    ro.observe(svg);
  }
}

// The table view.
{
  const cols = [
    ['Vehicle', (v) => esc(v.name)],
    ['Drive', (v) => v.drive],
    ['Front', (v) => fmt(v.spec.frontWeight * 100, 0) + '%'],
    ['Gradient PR', (v) => fmt(v.physRaw.gradient)],
    ['Gradient P', (v) => fmt(v.phys.gradient)],
    ['Textbook P', (v) => fmt(v.physTextbook)],
    ['Skidpad P', (v) => fmt(v.phys.skidpad)],
    ['Skidpad PR', (v) => fmt(v.physRaw.skidpad)],
    ['Full lock P', (v) => fmt(v.phys.fullLock)],
    ['Full lock PR', (v) => fmt(v.physRaw.fullLock)],
    ['Limit P', (v) => v.phys.limit],
    ['Limit PR', (v) => v.physRaw.limit],
    ['Response PR', (v) => fmt(v.physRaw.response, 3)],
    ['Response P', (v) => fmt(v.phys.response, 3)],
    ['Power P', (v) => fmt(v.phys.powerOn)],
    ['Power PR', (v) => fmt(v.physRaw.powerOn)],
    ['Lift P', (v) => fmt(v.phys.liftOff)],
    ['Brake P', (v) => fmt(v.phys.brake)],
    ['Lane PR', (v) => v.physRaw.lane || '–'],
    ['Lane P', (v) => v.phys.lane || '–'],
    ['Spins P', (v) => (v.phys.runs ? v.phys.spins : '–')],
    ['Spins PR', (v) => (v.physRaw.runs ? v.physRaw.spins : '–')],
  ];
  document.getElementById('t').innerHTML = '<thead><tr>' + cols.map((c) => '<th>' + c[0] + '</th>').join('') + '</tr></thead><tbody>' + sorted.map((v) => '<tr>' + cols.map((c) => '<td>' + c[1](v) + '</td>').join('') + '</tr>').join('') + '</tbody>';
}
}
</script>
</body>
</html>
`;
}
