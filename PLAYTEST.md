# Human playtest handoff

Build **0.9.0**, tuning **5**, seed **1980**. See the README's 0.9.0 section for what changed. Runtime behavior and feel for 0.9.0 are **awaiting human playtest**.

Start with an ordinary uncoached attempt, then try whichever checks arise naturally.

1. **First impression.** Try the arrow / C / V / X hints and replay them with H. Does the demo sweep cleanly left-to-right? Is the ship obvious, and does the eight-cell CORE display explain the objective?
2. **Flight, brake, and boost.** Orbit both directions; turn inward, fire (`X`), brake (`C`), and boost (`V`). Does firing feel crisp and unrestricted with zero overheat lockout? Does `V` feel snappy for dodging phase blobs or snapping to a new angle?
3. **Barrier-piercing homing phase blob (drag + shootable physics) & pump-action sniper cannon.** Sit still, creep slowly, or bob radially in/out along the cannon's line of sight after Round 1's 1.5 s opening grace. Confirm the magenta core charge triggers briskly (`~0.95 s` idle, faster when spamming shields), telegraphing for **0.75 s** with the wavy barrier-piercing beam + warbly violet core barrier before launching the **235 u/s** space-warping **homing** energy blob straight through every ring. Notice it gradually loses speed over its 4.2 s chase, and shoot it while kiting: does each bullet physically shove it back, slow it further, chip its glowing HP arc, and shatter it after 6 hits while standing still still gets punished? Next, open a gap to the core and watch the regular cannon: do the twin converging sniper rails close as the shotgun pump-action linkage racks back, snap forward with a sharp *ka-chink* into a blazing white-gold beam + muzzle star glint, and crack off a **460 u/s** sniper bolt with juicy recoil and flash? Are both telegraphs readable with sound on and with `M` muted?
4. **Splash ricochet shrapnel & flanking sparks.** Shoot shields, sparks, blobs, and the core at various angles. Do primary impacts kick off twin bright amber-gold ricochet splinters that splash damage into adjacent ring back-faces, sparks, or blobs without chaining infinitely? Also sit aimed at the castle as sparks detach: do sparks curve smoothly around your firing line to flank from the sides?
5. **Round 2 escalation (gravity & lead cannon).** Reach Round 2. Feel the subtle orbital pull outside the rings (idle ships drift toward the outer shield; orbiting feels gently assisted). Confirm inner-face ring zaps still never pull you into the core. Watch the cannon lead your orbit—does changing speed with thrust, `C`, or `V` during the 0.20 s lock cleanly dodge it?
6. **Shield truth, zap, and rebuild.** Hit segments twice, shoot through moving gaps, and fly into an intact ring. Confirm two-stage zap (0.45 s shorted → sputtering), no stun-lock between rings, and ring discharge after camping 2.2 s inside a destroyed ring lane.
7. **Reactor phases & Round 3+.** Watch strained (5 HP) and critical (2 HP) phases, 2-shot bursts, 3-way spreads, critical ring reversals (confirm reversal warning resets cleanly if you die during one), and Round 3+ cracked-segment healing.
8. **Transitions & banners.** Die, hold `X` through respawn, clear castles (living clears 3, 6, 9… grant an extra life up to 5), and lose all lives. If an in-flight shot destroys the castle after your final death, confirm the `GAME OVER` banner stays visible.
9. **Browser, reduced motion, and sustained play.** Resize (including narrow windows), blur/focus while holding keys or stunned, mute/unmute with `M`, restart with `R`, and check reduced-motion mode (no shake/hit-stop/waves; phase beam, blob contour, and zap cues remain clear). Confirm bloom no longer leaks into the bottom footer.

## Feedback format

- **Build/tuning version; browser and approximate window size:**
- **Round and action:** what you were doing.
- **Expected / observed:** what you wanted versus what happened.
- **Feel:** too fast/slow, weak/strong, clear/confusing, easy/hard.
- **Frequency:** once, sometimes, or reliably.
- **Priority:** blocks play, affects fairness/readability, or polish preference.
