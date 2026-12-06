# Star Castle

![Star Castle illustrated cover art](docs/cover.png)

[Play in your browser](https://stevencasteel.github.io/star-castle/) · [Play on itch.io](https://stevencasteel.itch.io/star-castle)

![Star Castle gameplay: a ship approaches breaches in the rotating shields](docs/gameplay.png)

A compact procedural browser game: breach rotating shields, wear down the central boss, and evade sparks and cannon fire. Canvas 2D, TypeScript, Vite, native Web Audio, zero runtime dependencies, no menus or imported gameplay assets.

The cover is promotional artwork generated with AI; the gameplay screenshot above shows the procedural game. Artwork prompt and provenance: [`docs/COVER.md`](docs/COVER.md).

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

Build **0.7.0**, tuning version **3**, gameplay seed **1980**. This revision fixes the bugs found in an external audit of 0.6.0, adds new mechanics that give the boss fight more depth, and upgrades the presentation. It has been compiled, run in a browser and checked with scripted simulation runs. It has **not yet had a full human playtest**.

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

`dist/` contains the production build for static hosting. GitHub Pages deploys automatically from `main` through `.github/workflows/pages.yml`. The same relative-path build can be zipped with `index.html` at the archive root for itch.io. The development preview remains local to this machine.

## Controls

| Key | Action |
| --- | --- |
| Left / Right | Rotate; simultaneous inputs cancel |
| Up | Thrust; cut off during the hard zap, 40% while sputtering |
| C | Retro brake: bleed velocity in any heading |
| X | Fire; hold to repeat, or tap |
| R | Restart the run immediately |
| M | Toggle sound |
| H | Replay controls without pausing |

Down, V, and Space are unassigned. Audio unlocks on a gameplay key or pointer gesture. Leaving the page or changing focus suspends simulation, clears input, and silences audio; returning discards elapsed time.

## Combat and continuity

The core has eight health. An ordinary hit removes one; a **counter-shot** (any core hit while the cannon is charging or locked) removes two and puts the cannon straight into its 0.65 s recovery without firing. Reactor phases are set by remaining health: intact (8–6), strained (5–3, rings ×1.15) and critical (2–1, rings ×1.3). The last hit triggers one clear, even when several bullets arrive together.

Ring rebound follows the resolved surface normal, away from the contacted material, and preserves tangential motion before enforcing the ship's speed cap. Outer and side faces rebound at the larger of 150 units/s and 65% of the incoming normal speed. Faces whose normal points toward the core rebound at a fixed 28 units/s, so the ship drifts away from the ring instead of being launched into the core. Rings remain solid, including during protection or stun.

A zap lasts 1.2 s: 0.45 s with no thrust or brake, then 0.75 s of sputtering thrusters at 40% authority. Only the first contact stuns. Further contacts still bounce, but cannot stun again until 0.45 s after the stun ends. Shots keep the speed they were fired with: shots fired while zapped stay slow after recovery. Firing cadence stays 0.14 s.

Spawn protection prevents lethal damage but does not prevent ring zaps. **The core body, sparks, and enemy orbs still cost a life on unprotected contact.** Zapping itself grants no extra invulnerability and causes no boss or shield damage. A rebound can therefore carry the ship into another hazard. Death, castle clear, and full restart clear stun and its penalties.

Start with three lives. Death clears orbs and cannon charge, reattaches sparks, preserves boss/shield damage, and respawns after 0.8 s. Surviving clears 3, 6, 9… award one life up to five. A death earlier in a castle does not disqualify a later living clear; a death in the finishing-hit tick or a finishing bullet during the death beat earns no bonus. Bonuses at five lives are discarded. Final death shows a 2.6 s game-over banner with the round reached, then restarts; a later finishing bullet cannot extend that deadline. Normal castle transitions last 1.4 s, preserve lives, and create a full-health boss and shields.

## Authoritative configuration

Gameplay values live in `src/config.ts`. Distances are logical units; rates use seconds and radians internally.

| System | Delivered configuration |
| --- | --- |
| Composition | 960×816; fixed 48-unit HUD, 960×720 arena, 48-unit footer. Uniform letterboxing; DPR capped at 2. Intended minimum viewport 800×680 CSS pixels. |
| Simulation | 60 Hz; at most five catch-up ticks. Cosmetic delta capped at 0.05 s. Time tolerance 1e-9 s. |
| Ship | Visible 24×16 triangle, 85% inset collision hull. Fresh-run position (480,620), heading up. Turn 270°/s, thrust 220 units/s², retro brake 300 units/s², speed cap 260 units/s, zero drag. |
| Derived motion | 180° turn: 0.667 s. Rest to cap: 1.182 s. Counter-thrust stop at cap: 1.182 s / 153.6 units, excluding turn time. Analytical values, not measurements. |
| Player fire | Normal 620 units/s; zapped 310. Radius 2, trail 8, no ship-velocity inheritance. Interval 0.14 s, press buffer 0.08 s, maximum 64 shots. |
| Castle | Center (480,360), core radius 22, decorative barrel length 32, core health 8. Ring radii 144/112/80, thickness 10, twelve sectors each, offsets 0°/10°/20°, two health per segment. |
| Ring rebuild | Entirely destroyed ring waits 0.65 s before rebuilding. Occupied annulus stays dashed/pending and non-solid; leaving starts the full warning again. After 2.2 s of continuous occupation the ring discharges: outward push to at least 160 units/s plus a zap. Boss health is unaffected. |
| Ring zap | Duration 1.2 s: 0.45 s hard short, then 40% thrust/brake. 0.5× bullet travel speed. Rebound 150 units/s minimum (28 units/s on core-facing faces), restitution 0.65, overall ship cap 260. Re-stun immunity until 0.45 s after the stun ends. |
| Cannon | Turn 100°/s; charge eligibility within 6° and a clear radius-aware ray. Charge 0.45 s, last 0.20 s locked; recovery 0.65 s. Blocked release visibly discharges and takes full recovery. |
| Enemy orbs | Speed 240 units/s, radius 7, maximum 16. Straight, no wrapping; shields absorb without damage. |
| Sparks | Maximum three; 18×14 jagged outline, radius 6, one hit to destroy. Acceleration 150 units/s², turn cap 110°/s, angular acceleration 300°/s². Speed cap follows progression below. |
| Spark scheduling | First castle 6/9/12 s; later castles and death reattachment 2/4/6 s. Replacements wait at least 3.5 s. Recent replacement minimum waits survive another death. |
| Detachment safety | Warning at least 0.45 s; defer by 0.5 s if wrapped separation is under 96 units or projected closest approach within 0.75 s is under 48 units. |
| Respawn | Eight candidates on a 360×260 ellipse. Zero momentum, face the core, 1.2 s protection. Cannon charge inhibited for 1.4 s; spark countdowns pause during the death beat. |
| Numerical bounds | Sweeps use 0.001-unit distance and 0.000001 tick-fraction tolerances, 0.025-unit separation, up to twelve slide/projection contacts. |
| Resource limits | 400 particles, 128 transient visual pulses, 16 shake impulses, 16 sounding audio voices including three sustained oscillators. |

| Round | Outer / middle / inner ring speed | Spark speed cap |
| --- | --- | --- |
| 1 | +12 / −16 / +20°/s | 110 units/s |
| 2 | +12 / −16 / +20°/s | 130 units/s |
| 3 | +15 / −20 / +25°/s | 130 units/s |
| 4 | +15 / −20 / +25°/s | 145 units/s |
| 5 onward | +18 / −24 / +30°/s | 145 units/s |

Progression never shortens warnings, commitments, recovery, replacement delays, or protection. Ship flight and the eight-health boss remain fixed across rounds.

## Collision and spawn decisions

`src/geometry.ts` shares exact curved-sector queries across bullets, the inset triangular hull, and cannon clearance. Sweeps include rotating boundaries and hull rotation; wrapped movement splits at arena edges. Bullets resolve first contact by time and stable ID; equal-time geometry contacts prefer outer ring then lower sector. Destruction timestamps let later bullets use newly opened gaps while preserving earlier ship contacts. Every accepted shot also sweeps the center-to-muzzle path, preventing a near-wall shot from spawning beyond a shield.

Protected core contact separates and removes inward velocity. Ring contact uses the new rebound response. End-of-tick projection resolves remaining edge overlaps without granting penetration. Rebuilds check the full annulus against the active hull, including while zapped. Sparks/orbs retain their within-tick death/absorption times for chronological contacts. Core destruction and ship death are collected before cleanup, so a final-hit trade counts both once.

`src/spawn.ts` projects attached sparks to their future release positions, then estimates arrival using wrapped distance, inherited tangential speed, acceleration, and the round speed cap. It also estimates cannon aim/inhibit/charge/flight time through shields projected to release. Latest earliest arrival wins; current wrapped separation breaks ties. It consumes no randomness. The prediction assumes a stationary spawn candidate and does not forecast player controls, future bullets, later cannon openings, or delayed rebuilds. Protection and attack scheduling supply the fixed grace periods.

Spark mounts prefer surviving sectors. Replacements reject close or predicted-dangerous mounts, then consider empty bearings; if all fail, they use the farthest bearing. Mount centers sit 12 units outside each ring centerline. These details and the spawn ranking were unspecified in the original handoff. A xorshift32 generator chooses mounts with seed 1980, reset on a fresh run; cosmetic randomness is independent.

## Presentation and audio

| Feedback | Configuration |
| --- | --- |
| Drawing | Original palette; 1.5/2/3 line widths, glow width 6 at opacity 0.16. Quarter-resolution blur bloom added back additively (skipped where canvas filters are unsupported). Pre-rendered starfield/nebula backdrop with twinkling stars and a phase-driven reactor glow. Banners for round, phase, castle destroyed and game over. |
| Thrust/fire | Plume 18 in 0.04 s, settles to 14 over 0.08 s, releases within 0.10 s. Interior engine stretch at most 3%; weapon recovery 0.08 s. Muzzle radius 6→9 over 0.08 s. No routine-fire shake. |
| Damage/debris | Shield hit 0.09 s, four flecks 0.16 s; break eight fragments 0.28 s at 50–110 units/s plus ring velocity. Core hit 0.16 s. Zap contact accent 0.18 s; electrical frame and countdown follow stun. |
| Endings | Death fourteen hull-edge pieces within 0.55 s. Castle curved arcs/core facets stagger 0.12 s and clear by 0.65 s; wave radius 180 over 0.45 s. Reconstruction occupies the final 0.20 s of transition. |
| Shake/hit stop | Break 0.6 units / 0.08 s; death 3 / 0.25 s; castle 5 / 0.35 s. Hard combined cap 5; HUD stays stationary. Death stop 0.05 s; castle 0.07 s; simultaneous trade takes the longer stop. |
| Clocks | Stun, protection and warnings use simulation time. Cosmetic recovery and hit-stop release use bounded presentation time. Stopped frames discard gameplay backlog and hold current transforms until simulation resumes. |
| HUD/hints | Core health, round, lives. Hint 4–10 s then 0.25 s fade; H reveal 0.15 s. Three 0.8 s demos. Key travel 2, release 0.10 s. Life gain 1→1.15→1 in 0.25 s; round accent 0.25 s; mute accent 0.15 s. |
| Audio | Master gain 0.22 into compression; three reused oscillators plus at most thirteen sounding transients. One reusable 1-second generated noise buffer; ±2% cosmetic variation. Ordinary cues reserve four slots. Higher priorities fade lower cues for 8 ms before taking their slots. |
| Mix | Routine bus ducks to 0.30 over 0.012 s, holds 0.12 s, recovers 0.28 s. Warnings/rewards/blasts bypass ducking. No music or recordings. |
| Cue durations | Shot 0.045 s; shield hit 0.06; break 0.10; core hit 0.12; zap 0.18; cannon 0.12; blocked fizz 0.08; absorption 0.06; spark pop 0.08; spawn 0.10; life 0.18; death 0.25; castle 0.40. Exact gains/envelopes are in `CONFIG.audio` and `CONFIG.feedback`. |
| Reduced motion | Disables hit stop, camera shake, key travel, engine/weapon deformation, life scaling, moving demos and victory wave. Electrical brackets hold steady; countdown remains truthful. Particle travel 35%, opacity 0.30 versus normal 0.60. |

The original concave rear notch crossed the specified triangular collision hull. The visible outer triangle is closed, with the notch drawn inside it, preserving honest collision bounds. The core's radius-22 circle likewise exposes its collision extent. These documented visual corrections retain the configured sizes.

## Verification and human review

0.7.0 was typechecked, built and run in Chromium. A development-only `window.__starCastle` handle was used to script these checks:

- a passive ship in a ring lane is never stunned for more than 1.2 s at a time
- grazing an inner face no longer drifts the ship into the core
- a shot fired at the edge appears on the far side
- a counter-shot deals ×2 and shorts the cannon
- phases trigger at 5 and 2 health
- camping in a destroyed ring triggers a discharge
- the brake stops the ship from full speed in 0.87 s
- game over shows its banner, then the run resets

Firefox was not tested directly. Feel, balance and audio mix still need a human playtest. See `PLAYTEST.md`.
