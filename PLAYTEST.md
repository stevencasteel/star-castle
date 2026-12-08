# Human playtest handoff

Build **0.9.0**, tuning **5**, seed **1980**. See the README's 0.9.0 section for what changed. Runtime behavior and feel for 0.9.0 are **awaiting human playtest**.

Start with an ordinary uncoached attempt, then try whichever checks arise naturally.

1. **First impression.** Try the arrow / C / V / X hints and replay them with H. Does the demo sweep cleanly left-to-right? Is the ship obvious, and does the eight-cell CORE display explain the objective?
2. **Flight, brake, and boost.** Orbit both directions; turn inward, burst-fire, brake (`C`), and boost (`V`). Does `V` feel snappy for escaping trouble or snapping to a new angle? Does boosting vent a useful chunk of weapon heat?
3. **Weapon heat & fire discipline.** Hold `X` continuously: after 6 shots the gun should overheat, vent for 1.15 s, and show `OVERHEAT`. Then try 3–4 shot bursts with short pauses: does the gauge cool smoothly and reward deliberate timing? Check that a counter-shot (`×2`) instantly clears your heat.
4. **Target lock (anti-camping).** Sit still in one spot (or micro-wiggle in a small box) after Round 1's opening grace. Watch the amber/red scanner brackets tighten around the ship, then pin a crimson strike reticle on the floor for 1.0 s before detonating. Thrust or boost out during the 1.0 s warning—is the telegraph unmistakable both with sound on and with `M` muted? Does moving normally keep the lock away?
5. **Flanking sparks.** Sit aimed at the castle as sparks detach. Instead of flying straight into your muzzle, do sparks curve smoothly around your firing line to flank from the sides?
6. **Round 2 escalation (gravity & lead cannon).** Reach Round 2. Feel the subtle orbital pull outside the rings (idle ships drift toward the outer shield; orbiting feels gently assisted). Confirm inner-face ring zaps still never pull you into the core. Watch the cannon lead your orbit—does changing speed with thrust, `C`, or `V` during the 0.20 s lock cleanly dodge it?
7. **Shield truth, zap, and rebuild.** Hit segments twice, shoot through moving gaps, and fly into an intact ring. Confirm two-stage zap (0.45 s shorted → sputtering), no stun-lock between rings, and ring discharge after camping 2.2 s inside a destroyed ring lane.
8. **Reactor phases & Round 3+.** Watch strained (5 HP) and critical (2 HP) phases, 2-shot bursts, 3-way spreads, critical ring reversals (confirm reversal warning resets cleanly if you die during one), and Round 3+ cracked-segment healing.
9. **Transitions & banners.** Die, hold `X` through respawn, clear castles (living clears 3, 6, 9… grant an extra life up to 5), and lose all lives. If an in-flight shot destroys the castle after your final death, confirm the `GAME OVER` banner stays visible.
10. **Browser, reduced motion, and sustained play.** Resize (including narrow windows), blur/focus while holding keys or stunned, mute/unmute with `M`, restart with `R`, and check reduced-motion mode (no shake/hit-stop/waves; lock reticle, heat arc, and zap cues remain clear). Confirm bloom no longer leaks into the bottom footer.

## Feedback format

- **Build/tuning version; browser and approximate window size:**
- **Round and action:** what you were doing.
- **Expected / observed:** what you wanted versus what happened.
- **Feel:** too fast/slow, weak/strong, clear/confusing, easy/hard.
- **Frequency:** once, sometimes, or reliably.
- **Priority:** blocks play, affects fairness/readability, or polish preference.
