# Aircraft Flight Models & Controllability Audit

Headless harnesses executed via Node 24 + Vite SSR against live TypeScript modules (`DT = 1/120 s`), zero repo files modified:
- `/Users/mcialowicz/.gemini/antigravity-cli/brain/6b86fff2-5335-45bb-831a-864ccc4fce11/scratch/flight/harness.mjs` → `telemetry.json`
- `/Users/mcialowicz/.gemini/antigravity-cli/brain/6b86fff2-5335-45bb-831a-864ccc4fce11/scratch/flight/probes.mjs` → `probes.json`

---

## 1. Per-Airframe Quantitative Flight-Test Telemetry Table (All 11 Styles)

| ID (`style`) | `Vstall` (m/s) | `Vcruise` / `Vmax` (m/s) | `Vmax/Vs` | Level Trim `@Vmax` | `ClimbMax` (m/s) | Roll Rate Fast (°/s) | Spiral 25°→10s (Coord.) | Stall Toggles (6 s) | Hands-Off Stall Rec (s) | Load Lim / Peak `+G` / `-G` (Trimmed `@Vmax`) | Takeoff / Launch (dist / s) | Chase Lag `@Vmax` (`+m` / `%range`) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `plane` (`cessna`) | 24.9 | 50.4 / 58.2 | 2.34 | -0.339 | 9.2 | 57.2 | 25.0→24.3° | 33 (3.2 Hz) | 2.00 | +3.8 / +3.13 / -1.65 | 259 m / 15.0 s | +4.4 m (+30%) |
| `cub` (`cub`, float) | 20.7 | 39.3 / 46.0 | 2.22 | -0.334 | 10.7 | 55.6 | 25.0→22.8° | 22 (2.2 Hz) | 1.08 | +3.8 / +3.03 / -1.32 | Water: 202 m / 15.1 s (`p=0.5`) | +3.5 m (+24%) |
| `beaver` (`beaver`, float) | 28.2 | 46.6 / 54.3 | 1.93 | -0.254 | 7.7 | 55.6 | **25.0→26.0°** | 39 (3.8 Hz) | 2.69 | +3.8 / +3.11 / -0.91 | Water: 465 m / 24.2 s (`p=0.5`) | +4.1 m (+28%) |
| `jet` (`iskra`, A-37B) | 45.8 | 212.0 / 257.7 | 5.63 | -0.552 | 105.1 | 98.9 | 25.0→24.5° | **123 (11.8 Hz)** | 5.65 | +6.0 / +5.04 / **-7.91** | 294 m / 10.9 s | **+19.4 m (+102%)** |
| `f16` (`f16`) | 60.2 | 338.9 / 414.8 | 6.89 | **-0.614** (>0.6) | 171.4 | 173.0 | 25.0→25.7° | **127 (12.2 Hz)** | 4.54 | +9.0 / +7.80 / **-9.93** | 408 m / 10.2 s | **+31.2 m (+130%)** |
| `spooky` (`cargo`, C-130) | 46.9 | 110.0 / 127.0 | 2.71 | -0.417 | 31.1 | 34.0 | 25.0→23.4° | **135 (12.9 Hz)** | 6.47 | +3.0 / +2.78 / -2.00 | 716 m / 22.9 s | +9.6 m (+24%) |
| `glider` (`glider`, foot) | 9.5 | 14.1 / 12.5* | 1.32 | n/a | -0.25* | 32.3 | 25.0→2.9° | 3 | 1.23 | +4.0 / +2.34 / -1.67 | Flat: no; 15% slope: 11.5 s | +0.9 m (+10%) |
| `gyro` (`gyro`) | 13.2 | 35.0 / 40.5 | 3.06 | -0.395 | 7.2 | 58.7 | 25.0→13.4° | 0 (no stall) | 0.27 | +3.5 / +2.36 / -2.91 | 74 m / 6.15 s (cold=pre-rot) | +3.0 m (+28%) |
| `sleigh` (`sleigh`, magic) | 15.2 | 37.3 / 43.0 | 2.83 | -0.374 | 19.2 | 58.6 | 25.0→13.2° | 0 (no stall) | 0.17 | +4.0 / +2.74 / -2.61 | 28 m / 3.73 s | +3.2 m (+20%) |
| `md500` (`md500`, heli) | 42.0† | 40.0 / 64.8 | n/a | col 0.588 / 0.785 | 7.7 | 32.3°/s pitch | n/a | n/a | n/a | TWR 1.7; 0-col sink 10.84→1.50 | Hover liftoff 6.03 s | +4.9 m (+35%) |
| `apache` (`apache`, heli) | 96.7† | 46.4 / 81.5 | n/a | col 0.588 / 0.827 | 7.8 | 32.3°/s pitch | n/a | n/a | n/a | TWR 1.7; 0-col sink 11.09→1.76 | Hover liftoff 6.02 s | +6.1 m (+26%) |

*\*Glider: `Vmax` column = best L/D speed (`12.5 m/s`, L/D = 12.1), `Vcruise` = neutral-stick glide (`14.1 m/s`), `ClimbMax` = min sink (`-0.25 m/s` @ `10.1 m/s`). †Helicopter `Vstall` is nominal wing placeholder.*
*All wheeled airframes passed ground-steer stability (max bank ≤ 1.1°, no ground-loops) and landing flare tests at `1.5` and `3.5 m/s` sink (1 touchdown, `0.00 m` bounce, clean rollout).*

---

## 2. Top 6 Highest-Impact Root-Cause Findings (Proven Defects)

### Finding 1 [P0 — Physics Corruption]: Crashed Floatplanes (`cub`, `beaver`) Poison RigidBody State to `NaN` in Water
- **Location:** `src/physics/plane.ts:503, 715-720` (`Plane.wreckForces`) → `src/physics/plane.ts:405` (`Plane.floatForces`).
- **Telemetry & Repro:**
  - Place `cub` or `beaver` on `flatWorld({ height: () => -20, waterLevel: 0, surface: 'water' })`, `body.velocity = new V3(0, -1, -25)` (zero lateral component, `across === 0`), call `crash(...)`, step once (`dt = 1/120`).
  - Result: `body.position` becomes `[NaN, NaN, NaN]` on step 1 for both `cub` and `beaver`.
- **Root-Cause Mechanism:** `applyForces(dt, world)` calls `this.wreckForces(world)` without passing `dt`; `wreckForces` calls `this.floatForces(world, 0)`. At `plane.ts:405`, `Math.min(resist, (b.mass * Math.abs(across)) / dt / (2 * n))` evaluates `0 / 0 = NaN` whenever `across === 0`, and for `across !== 0` evaluates `Infinity`, disabling the stability clamp on lateral keel force.
- **Verification Gate (Vitest):** For `cub` and `beaver`, crash afloat with `velocity = new V3(0, -1, -25)` and `velocity = new V3(12, -2, -20)`; step 120 frames; assert `Number.isFinite(body.position.x && body.position.y && body.position.z)` and `body.velocity.length() < 30`.

### Finding 2 [P0 — Touch Control Breakage]: Touch Thumbstick Diagonal Push Clobbers Airborne `mouseAim` Heading Every Substep
- **Location:** `src/controls/touch-layout.ts:59-74` (`stickPush`), `src/gameplay/simulation.ts:5603` (`sideways`), `src/gameplay/simulation.ts:5730-5748` (`flyAim`).
- **Telemetry & Repro:**
  - Fly `plane` (`cessna`) at `45 m/s` in touch/aim mode. Drag right thumb to command a `45°` right turn (`aimYaw = -45°`). Simultaneously hold left thumbstick forward to throttle up at `(dx = 8 px, dy = -50 px)` — only `9°` off vertical (`stickKeys = ['KeyW']`, no A/D).
  - Measured: `stickPush.x = +0.0588` (non-zero) → `sideways()` returns `+0.0588` → `if (side)` in `flyAim` immediately overwrites `this.aimYaw = Math.atan2(-v.x, -v.z)`. After 3 s: `aimYaw = 0.4°`, plane heading = `0.9°` instead of `45°`.
  - Related defect (`simulation.ts:5758-5769`): `flyGlider` in aim mode does NOT update `aimYaw` when steering on foot (`A/D`), so turning during the foot-launch run snaps the glider back toward the old heading on liftoff.
- **Root-Cause Mechanism:** `stickPush()` returns a non-zero continuous `x` for any `dx !== 0` outside the circular deadzone, whereas `flyAim` uses a boolean truthy check `if (side)` designed for discrete `A`/`D` key presses to hijack `aimYaw` to ground-track velocity (`atan2(-v.x, -v.z)` — also using ground velocity rather than airspeed in crosswinds).
- **Verification Gate (Vitest):** With `touch = true`, `stick = stickPush(8, -50, 56)`, `aimYaw = -45°`, step `flyAim` + `plane.step` for 3 s; assert aircraft turns at least `30°` right and `aimYaw` is not reset to `0°`.

### Finding 3 [P1 — Autopilot Control Law]: `mouseAim()` Pulls Positive-G Inverted Dives, Rolls the Long Way Round, Snaps at Zenith, and Ignores `Gyro.liftShare`
- **Location:** `src/physics/plane.ts:791-805` (`mouseAim`).
- **Telemetry & Repro:**
  1. **Inverted positive-G dive (`plane.ts:791-792`):** `upright = Math.max(b.up.y, 1 / autopilotRules.maxLoad)` clamps to `+0.5` when inverted (`b.up.y < 0`), commanding `+2.0g` *toward the ground*. From level inverted (`roll = 180°`, `y = 500 m`, aiming straight level):
     - `spooky`: pulls `+1.89g` inverted, dives `-52.1 m/s`, loses **290.2 m** altitude (4.04 s to upright).
     - `plane`: pulls `+1.80g` inverted, dives `-28.8 m/s`, loses **119.2 m**.
     - `glider`: pulls `+1.84g` inverted, loses **78.9 m**. `f16`: hits `+3.25g` inverted, loses **37.1 m**.
  2. **Non-wrapped bank error (`plane.ts:803-805`):** `bank - banked` is never wrapped to `[-π, π]`. F-16 banked `-160°` aiming `30°` right (target `+45°`): `cmd.roll = +1.0` (rolls **+205° the long way** instead of `-155°`).
  3. **Zenith track discontinuity (`plane.ts:798-800`):** `track = Math.atan2(-path.x, -path.z)` has no vertical guard; crossing vertical (`v.z: -7.6 → +7.6` at `220 m/s`), `cmd.roll` jumps **`0 → -1.0`** in 1 substep.
  4. **`Gyro` `liftShare` omitted (`plane.ts:795`):** `lift` divides by `q * spec.wingArea` without `* plane.liftShare`; at `rotor = 0.7` (`liftShare = 0.49`), `mouseAim` delivers only **`0.49g`** instead of `1.00g`.
- **Verification Gate (Vitest):** (a) Inverted `spooky`/`plane` under `mouseAim` aiming level never commands `load > 0.2` while `body.up.y < 0` and loses `< 120 m` / `< 50 m`; (b) F-16 at `bank = -160°` aiming `+30°` right outputs `cmd.roll < 0` (shortest arc); (c) `Gyro` at `rotor = 0.7` aiming level outputs `actualLoadG ∈ [0.9, 1.1]`.

### Finding 4 [P1 — Aerodynamic Limit Cycle]: Stall-Edge Hard Switching Causes 3–13 Hz Chattering Limit Cycle (Up to 135 Flips / 6 s)
- **Location:** `src/physics/plane.ts:82, 86, 530, 548, 576, 614`; `src/engine/hud.ts:625-626, 1366`.
- **Telemetry & Repro:**
  - From `1.35×Vstall` at `600 m`, `throttle = 0.2`, hold `pitch = +1.0` for 6 s.
  - Measured `stalled` toggles (and full-cycle Hz): `spooky` **135 toggles (12.9 Hz)** pinned in `α ∈ [15.96°, 15.99°]`; `f16` **127 toggles (12.2 Hz)** in `[21.63°, 21.67°]`; `jet` **123 toggles (11.8 Hz)** in `[14.89°, 14.91°]`; `beaver` **39 (3.8 Hz)**; `plane` **33 (3.2 Hz)**.
- **Root-Cause Mechanism:** `pitchRules.stallBreak (3°) > pitchRules.pastStall (2°)` with a discontinuous step at `alpha > stallAngle` (`plane.ts:576`), plus a discontinuous `+0.15` `C_D` jump (`5× dragZero`, `plane.ts:530`) and instant `60%` roll-authority cut (`plane.ts:614`). Crossing `stallAngle + ε` instantaneously drops effective target α to `stallAngle - 1°`, bouncing α below `stallAngle`, turning `stallBreak`/drag/HUD-warning off, and repeating every ~40 ms. `hud.ts:625-626, 1366` displays `plane.stalled` directly with no hysteresis.
- **Verification Gate (Vitest):** Hold full aft stick from `1.35×Vstall` for 6 s on `plane`, `jet`, `f16`, `spooky`; assert `stalled` transitions `≤ 4` times (smooth ramp / hysteresis across stall entry & recovery).

### Finding 5 [P1 — Load Limits & Trim Saturation]: No Negative-G Limiter (`-9.93g` F-16 / `-7.91g` Iskra) and Untrimmable High-Speed Yoke Pitch on F-16
- **Location:** `src/physics/plane.ts:80, 569-572, 640-646`; `src/gameplay/simulation.ts:96, 5792`.
- **Telemetry & Repro:**
  1. **Unbounded negative G (`plane.ts:569-572`):** `loadLimit` only clamps upper `target` (`Math.min`), never lower `target`. Full forward push (`pitch = -1`) from trimmed level flight at `Vmax`: `f16` hits **`-9.93g` peak (`-9.23g` steady)** (exceeding its `+9g` limit); `jet` (`iskra`) hits **`-7.91g` peak (`-7.08g` steady)** (exceeding its `+6g` limit); `gyro` hits **`-2.91g`**.
  2. **Yoke trim saturation (`plane.ts:80`, `simulation.ts:96`):** `pitchRules.neutralLift = 0.45` hard-pins neutral yoke (`pitch = 0, trim = 0`) to `1.49×Vstall` for every airframe. For `f16` (`Vmax/Vstall = 6.89`), level flight at `Vmax = 414.8 m/s` requires `pitch = -0.614`, **exceeding `yokeRules.maxTrim = 0.60`** (31 clicks of `[`). Even at full nose-down trim (`-0.60`), releasing the yoke climbs at **`+31.59 m/s`**; at default neutral trim (`0`), releasing the yoke snaps **`+7.80g`** (`+7.27g` on `jet`).
- **Verification Gate (Vitest):** (a) Full forward stick at `Vmax` never exceeds `-0.5 * loadLimit` (or per-airframe negative limit) across all airframes; (b) every powered fixed-wing airframe achieves `|vy| < 1 m/s` level flight at `Vmax` within `[-yokeRules.maxTrim, +yokeRules.maxTrim]`.

### Finding 6 [P1 — Camera Coupling & Rotorcraft Physics]: 180° Loop Camera Flip, 1P Zero Up-Vector Singularity, +130% High-Speed Chase Lag, and `Helicopter` Ignoring Wind/Thermals
- **Location:** `src/engine/camera.ts:308-315, 324-329`, `src/engine/chase.ts:16-22`; `src/physics/helicopter.ts:158, 211-214`.
- **Telemetry & Repro:**
  1. **Camera loop singularities (`camera.ts:310, 329`):** Sweeping pitch `0°→360°` (yoke loop): third-person `cam.lookAt(target)` uses world up `(0,1,0)` → **`180.0°` single-frame flip** at zenith/nadir. First-person aim view computes `up.add((0,1,0)).normalize()` → norm reaches **`0.000000`** when inverted (`up = (0,-1,0)`).
  2. **World-space chase lag (`camera.ts:327`):** `smoothed.lerp(smoothed, point, 1 - exp(-dt * 12))` smooths world position instead of aircraft-relative offset, adding `V/12` m steady lag at 60 fps: `f16` lags **`31.2 m`** behind its `24 m` design range (**`+130%`**, effective `55.2 m`); `jet` lags **`19.4 m`** behind `19 m` (**`+102%`**, effective `38.4 m`).
  3. **`Helicopter` ignores `this.air` (`helicopter.ts:158`):** Uses `body.velocity` instead of `body.velocity.sub(this.air)`. In `10 m/s` crosswind + `3 m/s` thermal, both `md500` and `apache` record **`0.0000 m` drift and `0.0000 m` altitude change** over 5 s.
  4. **Touchdown `-0.75g` thrust step (`helicopter.ts:211-214`):** Touching down at `-0.5 m/s` with `collective = 0.58` (just below hover `0.588`) drops thrust from `0.986 W` to `0.25 W` in one step (`ay: +0.10 → -6.65 m/s²`) and skips all cyclic/pedal torques on the ground.
- **Verification Gate (Vitest):** (a) 360° pitch loop camera basis has max step rotation `< 10°` and 1P up-vector norm `> 0.5`; (b) chase camera offset at `400 m/s` stays within `±15%` of `spec.chase.range`; (c) `Helicopter` with `air = new V3(10, 0, 0)` and `hover = undefined` drifts downwind (`x > 10 m` in 5 s).

### Secondary Proven Defects (Worth Tracking)
- **Thermal step discontinuity × `120 Hz` `alphaRate` kick (`src/gameplay/air.ts:60`, `src/physics/plane.ts:562`):** Thermal sink ring jumps discontinuously `0 → -0.15` at `r = 1.5` and `-0.15 → 0` at `r = 1.0` (`±0.75 m/s` step in a `5 m/s` thermal). Differentiating `alpha` over `dt = 1/120 s` injects a **`18.6 deg/s` 1-frame pitch-rate jolt** on `glider` (`10.1 deg/s` on `gyro`).
- **`Gyro` engine-out flare blocked by `maxGroundAttitude` (`src/physics/plane.ts:567`):** Below `3 m` clearance, capping attitude to `10°` forces the nose down during an autorotation flare (`engineOutFlareLand` crashed at `5.84 m/s` sink despite steady-state glide sink of `2.53 m/s`).

---

## 3. Proven Defects vs. Subjective Handling-Feel Judgments

| Item | Classification | Evidence & How to Externally Validate Feel |
|---|---|---|
| Floatplane wreck `NaN`, Touch airborne `aimYaw` clobber, `mouseAim` inverted dive / unwrapped bank / zenith snap / gyro `liftShare`, 12 Hz stall chatter, unbounded `-9.93g`, F-16 untrimmable `-0.614 > 0.6`, 180° loop camera flip / 0-norm 1P up / +130% chase lag, Helicopter ignoring `this.air` | **Proven Physical / Control / Math Defects** | Deterministic headless telemetry & invariant failures above; fixable with unit tests. |
| Helicopter 0-collective auto-cushion survival (`10.84 m/s` → `1.50 m/s` safe landing from 300 m) | **Subjective Feel / Forgiveness Tradeoff** | Intentional arcade forgiveness vs. realism (no vortex-ring state or autorotation skill required). Validate via blind playtest A/B on helicopter landing crash rate and player frustration on keyboard/touch. |
| Jet speed/climb tuning (`f16` `414.8 m/s` Mach 1.22 at sea level; `iskra` `257.7 m/s`, `105.1 m/s` climb) | **Subjective Tuning / Map-Scale Tradeoff** | Exceeds real sea-level A-37B/TS-11 (`~215 m/s`, `~35 m/s` climb) and causes the F-16 to cross the 6 km map in ~15 s. Validate against map traversal time budgets and playtest target-tracking comfort. |
| `Gyro` pre-rotator parity (`74 m` cold vs `74 m` pre-rotated takeoff) | **Borderline Design Mismatch** | Comment in `gyro.ts:4-5` claims pre-rotation is needed before takeoff, yet `spinRate = 0.4/s` makes cold roll identical to pre-rotated. Validate whether players enjoy waiting 5 s or prefer instant roll. |
| Keyboard `ArrowUp`/`ArrowDown` instant `±1.0` pitch (`+5.91g` in 100 ms on `jet`, `-1.69g` in 250 ms on `f16`) | **Subjective Feel (except `-G` limit)** | High-speed tap authority is abrupt without airspeed-ramped input slew. Validate via keyboard-only blind playtest flying rings/formation at cruise speed. |
| Spiral `overbank / spiral > 1` on 6 airframes (`plane.ts:148` comment vs `vehicles.ts`) | **Spec/Comment Mismatch + Subjective Feel** | Comment says overbanking beats spiral past `acos(overbank/spiral)`, undefined when ratio `> 1`, yet dihedral + mild sideslip keeps 5 of 6 gently stable (`beaver` mildly diverges `25→26°`). Validate bank-hold feel in yoke playtests. |
