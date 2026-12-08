# Star Castle

![Star Castle illustrated cover art](docs/cover.png)

[Play in your browser](https://stevencasteel.github.io/star-castle/) · [Play on itch.io](https://stevencasteel.itch.io/star-castle)

![Star Castle gameplay: a ship approaches breaches in the rotating shields](docs/gameplay.png)

A compact procedural browser game: breach rotating shields, wear down the central boss, and evade sparks and cannon fire. Canvas 2D, TypeScript, Vite, native Web Audio, zero runtime dependencies, no menus or imported gameplay assets.

The cover is promotional artwork generated with AI; the gameplay screenshot above shows the procedural game. Artwork prompt and provenance: [`docs/COVER.md`](docs/COVER.md).

## Build 0.9.0: anti-camping phase blobs, mobility, and audit fixes

Tuning version **5**. It solves the stationary fire-spam strategy without throttling your gun, and fixes bugs and hot-path allocations found in an audit of 0.8.0.

**New systems**

- **Barrier-piercing homing phase blob (anti-camp & anti-spam).** Lingering within 115 units of a lagging anchor (1.9 s time constant), staying inside the cannon's ±24° line of sight without moving laterally (`< 125 u/s` tangential speed, 0.95 s build after 1.5 s Round 1 idle grace), or rapidly spamming shields/core charges a core distortion (active orbiting drains it at 1.2/s). At full charge, the core wraps in a violet phase barrier that absorbs gunfire for a fixed **0.75 s** telegraph (0.35 s tracking + 0.40 s locked) with a wavy magenta sightline piercing all three rings, glowing barrier intersection markers, a growing wobbling core singularity, and 3 rising warbly pulses. It then launches a **235 u/s** (radius 13, 115°/s homing turn, 4.2 s lifetime) space-warping homing energy blob straight through every shield ring. The blob gradually loses speed over time (exponential drag down toward 75 u/s) and can be **shot in a physical way**: gunfire damages it (6 HP, showing an integrity arc as it destabilizes), knocks its velocity back, lowers its homing speed, and shatters it on kill—rewarding active kiting while still punishing stationary camping.
- **Splash ricochet shrapnel.** Every primary player shot that strikes a shield segment, core, spark, or phase blob splits into **2 specular ricochet splinters** fanning at ±32° off the surface normal (440 u/s, 0.28 s lifetime, single-generation with no infinite chaining). Ricochets deal full damage to shields, sparks, core (normal 1 damage), and phase blobs (0.5× knockback), letting angled shots splash into inner ring back-faces, adjacent sparks, or nearby blobs.
- **Pump-action sniper cannon.** When the shields open, the core cannon fires blazing **460 u/s** sniper plasma slugs with a crisp muzzle flash, warp-grid shockwave, and rifle crack. Telegraphing keeps the full 0.45 s charge and 0.20 s lock: twin converging laser rails close as a mechanical shotgun pump-action linkage on the barrel racks back, then slams forward with a sharp metallic *ka-chink* into a blazing white-gold sniper beam and muzzle glint star before firing. From Round 2, it leads moving targets while tracking/charging.
- **Flanking sparks.** Pursuing sparks beyond 110 units that sit inside your forward firing cone (±50°) smoothly curve ±42° to the left or right instead of flying straight down your barrel, herding stationary ships from both sides while respecting their normal turn limits.
- **Impulse boost (`V`).** A 2.2 s cooldown thruster surge (+190 u/s along heading, brief 390 u/s cap decaying back to 260 over 0.32 s) for outmaneuvering homing phase blobs and dodging sniper locks. No invulnerability frames; disabled while zapped.
- **Reactor gravity well (Round 2+).** Turns the visual warp grid into physical orbital pull (28 / 40 / 54 u/s² by phase) strictly in the outer band (168–440 units): curves moving ships into orbit and drifts idle ships toward the outer shield ring, while remaining zero inside 168 units so inner-face zaps never drag a stunned ship into the core.

**Audit & bug fixes**

- **Audio voice cap & teardown.** Fixed `sustainedVoices` from 3 to 4 (accounting for the retro-brake loop), disconnected `StereoPannerNode` on graph teardown, and removed per-sound array/sort allocations in `Synth.startTime`.
- **Simulation-owned reversal warning.** Reversal chevrons and edge pulse now read `game.reverseWarned` directly instead of a presentation countdown, and death resets reversal warning so respawns never face a surprise flip.
- **UI & rendering fixes.** Clipped `bloomPass` to the playable arena so bloom no longer bleeds into the bottom footer; prevented posthumous castle kills (`lives === 0`) from overwriting the `GAME OVER` banner; ordered the controls hint demo left-to-right; removed per-bullet gradients, per-frame shake array copies, and hot-path `geometry.ts` arrays.
- **Corner muzzle wrap.** `Game.fire` now reuses `splitWrappedPath` for exact multi-axis corner wraps, and `resize()` guards against zero-sized viewports.

## Build 0.8.0: challenge and juice

Tuning version **4**. It builds on 0.7.0 below.

**Challenge**

- **Cannon attack patterns** unlock with reactor phase, gated by round so round 1 stays gentle. Strained: a two-shot burst down the same locked line, 0.16 s apart. Critical: a three-way spread at ±13°. Charge, lock and recovery times are unchanged, and the telegraph shows the pattern (an extra chevron for a burst, three laser sights for a spread).
- **Ring reversal.** From round 2, the critical phase reverses all rings every 5.5 s. A 0.9 s warning comes first: flashing chevrons show the new direction, two rising sirens sound and the screen edges glow red.
- **Shield regeneration.** From round 3, a cracked segment heals to full if it isn't hit for 6 s, so you have to commit to a breach.
- **More sparks.** 3 in rounds 1–2, 4 in rounds 3–5, 5 from round 6.
- **Endless escalation.** After round 5, ring speed rises 6% per round (up to ×1.45) and spark speed rises 6 units/s per round (up to 185).

**Juice**

- A spring-mass warp grid behind the arena. It sags into a gravity well around the reactor, deepening with each phase, and ripples outward from shots, breaks, core hits, deaths and the ship's wake.
- An additive ribbon trail behind the ship.
- Slow motion (×0.25, easing back over 0.7–0.9 s) on castle kills and game over.
- A laser sight from the cannon: dashed while charging, solid and pulsing once locked. A red edge glow shows while the cannon is locked on.
- Camera recoil on every shot and a zoom punch on castle kills.
- The core squashes on each hit, with floating `-1`/`-2` damage numbers and ember bursts.
- The HUD health bar shows lost health as white cells that drain away after a short delay.
- Energy bands travel around each ring in its spin direction.
- The deploy workflow now waits for itch.io to finish processing each build and fails if processing fails.

## Build 0.7.0: the overhaul

Build **0.7.0**, tuning version **3**, gameplay seed **1980**. This revision fixes the bugs found in an external audit of 0.6.0, adds new mechanics that give the boss fight more depth, and upgrades the presentation.

**Bug fixes**

- **Firefox audio.** `AudioParam.cancelAndHoldAtTime` is missing in Firefox. Every hold now goes through a fallback, so thrust, cannon and rebuild drones and the M mute key behave the same in every browser. A delayed note can no longer be stopped before it starts.
- **Ring stun-lock.** In 0.6.0, every new ring contact refilled the 2-second stun, so a ship bouncing between two intact rings could stay stunned indefinitely. Now only the first contact stuns. The ship then has an immunity window that ends 0.45 s after the stun does, so it always gets a moment of full control.
- **Core-ward rebounds.** Grazing the inner face of a ring used to fire a thrustless ship into the lethal core at 180 units/s. Inner-face rebounds are now a soft 28 units/s push.
- **Corner pushes.** When a shield sector's corner poked into the hull, the push could point straight at the core. It now pushes the ship directly away from that corner.
- **Edge shots.** Firing with the nose across the screen edge used to play the shot sound and start the cooldown but spawn nothing. The shot now leaves from the visible wrapped nose.
- Small fixes: resizing the window no longer snaps interpolated motion forward, and particle and pulse cleanup now uses swap-and-pop.

**New mechanics**

- **C: retro brake.** Shoulder vents bleed off velocity at 300 units/s² whatever way the nose points, stopping the ship from full speed in about 0.9 s. You can now hold position on a firing lane without turning around.
- **Counter-shot.** A core hit while the cannon is charging or aim-locked deals **2 damage**, shorts the cannon into recovery, and triggers a `COUNTER ×2` callout, a chord, a flash and a short hit stop. Facing down the barrel becomes the high-skill play.
- **Reactor phases.** At 5 health the core is **strained** and the rings spin 15% faster. At 2 it goes **critical**: rings run at +30%, vents spin and the core's heartbeat quickens. All warning, commitment and recovery times are unchanged.
- **Two-stage zap.** A zap now lasts 1.2 s: a 0.45 s hard short with no thrust or brake, then sputtering thrusters at 40% authority. Shots fired while zapped still travel at half speed and are drawn as short amber bolts.
- **Ring discharge.** Holding a destroyed ring open by sitting in its lane for 2.2 s now discharges it: the dashes charge amber, then shove the ship outward and zap it. This fixes the "camp forever" exploit noted in `PLAYTEST.md`.

**Presentation**

- A bloom pass, a static deep-space backdrop with a nebula wash and twinkling stars, and a reactor glow that grows hotter with each phase.
- Gradient-filled hull, flame-shaped thrust plume, retro jets, glowing shot streaks, and live electrical arcs while zapped.
- Banners for each round, reactor phase, castle destroyed and game over. Game over now holds for 2.6 s and shows the round reached.
- Stereo panning for positional sound effects, engine pitch that follows speed, and new cues for counter-shots, phase changes, discharges and game over.
- **Best round** is saved locally in `localStorage` and shown under the round counter.

## Launch

The locked development tools were used with Node 24.4.1 / npm 11.16.0.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173/ (or the URL Vite prints). Play starts immediately. Available verification/build commands:

```sh
npm run typecheck
npm run build
npm run preview
```

`dist/` contains the production build for static hosting. GitHub Pages deploys automatically from `main` through `.github/workflows/pages.yml`. The same relative-path build can be zipped with `index.html` at the archive root for itch.io.

## Controls

| Key | Action |
| --- | --- |
| Left / Right | Rotate; simultaneous inputs cancel |
| Up | Thrust; cut off during the hard zap, 40% while sputtering |
| C | Retro brake: bleed velocity in any heading |
| V | Impulse boost: short surge along heading (2.2 s cooldown) |
| X | Fire |
| R | Restart the run immediately |
| M | Toggle sound |
| H | Replay controls without pausing |

Down and Space are unassigned. Audio unlocks on a gameplay key or pointer gesture. Leaving the page or changing focus suspends simulation, clears input, and silences audio; returning discards elapsed time.

## Combat and continuity

The core has eight health. An ordinary hit removes one; a **counter-shot** (any core hit while the cannon is charging or locked) removes two and puts the cannon straight into its 0.65 s recovery without firing. Reactor phases are set by remaining health: intact (8–6), strained (5–3, rings ×1.15) and critical (2–1, rings ×1.3). The last hit triggers one clear, even when several bullets arrive together.

Ring rebound follows the resolved surface normal, away from the contacted material, and preserves tangential motion before enforcing the ship's speed cap. Outer and side faces rebound at the larger of 150 units/s and 65% of the incoming normal speed. Faces whose normal points toward the core rebound at a fixed 28 units/s, so the ship drifts away from the ring instead of being launched into the core. Rings remain solid, including during protection or stun.

A zap lasts 1.2 s: 0.45 s with no thrust or brake, then 0.75 s of sputtering thrusters at 40% authority. Boost is disabled while stunned. Only the first contact stuns; further contacts still bounce, but cannot stun again until 0.45 s after the stun ends. Shots keep the speed they were fired with.

Spawn protection prevents lethal damage (core, sparks, orbs, phase blobs) and pauses passive phase-blob buildup and gravity pull, but does not prevent ring zaps. **The core body, sparks, enemy orbs, and barrier-piercing phase blobs cost a life on unprotected contact.** Death, castle clear, and full restart clear stun, boost timers, and active phase blobs.

Start with three lives. Death clears orbs, phase blobs, and cannon/phase charges, reattaches sparks, preserves boss/shield damage, and respawns after 0.8 s. Surviving clears 3, 6, 9… award one life up to five. Final death shows a 2.6 s game-over banner with the round reached, then restarts. Normal castle transitions last 1.4 s, preserve lives, and create a full-health boss and shields.

## Authoritative configuration

Gameplay values live in `src/config.ts` (tuning version **5**, seed **1980**). Distances are logical units; rates use seconds and radians internally.

| System | Delivered configuration |
| --- | --- |
| Composition | 960×816; fixed 48-unit HUD, 960×720 arena, 48-unit footer. Uniform letterboxing; DPR capped at 2. Intended minimum viewport 800×680 CSS pixels. |
| Simulation | 60 Hz; at most five catch-up ticks. Cosmetic delta capped at 0.05 s. Time tolerance 1e-9 s. |
| Ship | Visible 24×16 triangle, 85% inset collision hull. Fresh-run position (480,620), heading up. Turn 270°/s, thrust 220 units/s², retro brake 300 units/s², speed cap 260 units/s, zero drag. |
| Player fire | Normal 620 units/s; zapped 310. Radius 2, trail 8. Interval 0.14 s, press buffer 0.08 s, max 64 shots. |
| Impulse boost (`V`) | +190 u/s along heading, temporary 390 u/s cap decaying to 260 over 0.32 s, 2.2 s cooldown. Disabled while stunned; no i-frames. |
| Phase blob | Lagging anchor (τ = 1.9 s, 115 u radius) or cannon ±24° sight cone with tangential speed < 125 u/s: 0.95 s camp build (+0.18/hit while camping, +0.035/hit while moving), 1.2/s drain, 1.5 s Round 1 idle grace. Fixed 0.75 s telegraph (0.35 s track + 0.40 s locked; core phase barrier absorbs shots while charging), 0.85 s cooldown. Pierces all shields at 225 u/s, radius 13, 115°/s homing turn, 3.8 s lifetime, max 4. |
| Gravity well | Round 2+; active in outer band 168–440 u (40 u smooth edge fade), 0 inside 168 u; inward pull 28 / 40 / 54 u/s² by reactor phase. Paused during spawn protection. |
| Castle | Center (480,360), core radius 22, barrel length 32, core health 8. Ring radii 144/112/80, thickness 10, twelve sectors each, offsets 0°/10°/20°, two health per segment. |
| Ring rebuild | Destroyed ring waits 0.65 s before rebuilding. Occupied annulus stays dashed/pending; after 2.2 s it discharges (outward push ≥ 160 u/s + zap). |
| Ring zap | Duration 1.2 s: 0.45 s hard short, then 40% thrust/brake. 0.5× bullet travel speed. Rebound 150 u/s min (28 u/s core-facing), restitution 0.65, re-stun immunity 0.45 s after stun. |
| Cannon | Turn 100°/s; charge within 6° on clear radius-aware ray. Charge 0.45 s (pump racks back), final 0.20 s locked (pump slams forward); recovery 0.65 s. Round 2+ leads target (0.65 factor, max 0.85 s flight). Patterns: single, strained 2-shot burst (0.16 s gap), critical 3-way spread (±13°). |
| Enemy sniper bolts | Speed 460 units/s, radius 7, maximum 24. Straight, no wrapping; shields absorb without damage. |
| Sparks | 3 (R1–2), 4 (R3–5), 5 (R6+); radius 6, one hit to destroy. Accel 150 u/s², turn cap 110°/s at 300°/s². Flanking arcs ±42° outside 110 u within ±50° of ship nose. |
| Resource limits | 400 particles, 128 transient pulses, 16 shake impulses, 16 audio voices (4 sustained + up to 12 transients). |

| Round | Outer / middle / inner ring speed | Spark speed cap | Sparks |
| --- | --- | --- | --- |
| 1 | +12 / −16 / +20°/s | 110 units/s | 3 |
| 2 | +12 / −16 / +20°/s | 130 units/s | 3 |
| 3 | +15 / −20 / +25°/s | 130 units/s | 4 |
| 4 | +15 / −20 / +25°/s | 145 units/s | 4 |
| 5 | +18 / −24 / +30°/s | 145 units/s | 4 |
| 6+ | +6%/round (cap ×1.45) | +6 u/s/round (cap 185) | 5 |

Progression never shortens warnings, commitments, recovery, replacement delays, target-lock warning, or protection.
