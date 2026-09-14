"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * The ink, while Blot reads.
 *
 * ⚠️ This is decoration, and that's a narrow exception to "motion is evidence,
 * not decoration" (see the retired nav-glow family). The mascot's own
 * `.blot-color-cycle` is the exception already on the books, kept because a
 * character is character, not a status claim — this inherits the same
 * constraint. The checklist above is the status; this carries no count, no
 * bar, no percentage, and never reacts to a real event.
 *
 * ⚠️ One focal point, not a field of particles: one blot that's clearly the
 * subject, three satellites for company, and nothing else.
 *
 * ⚠️ The blot becomes Blottie and goes back, which is the whole idea: Blottie
 * is an ink blot with legs, so a blot resolving into the character and
 * dissolving again is the one loading animation this product could run that no
 * other could. The crossfade is counter-weighted — the blob dims exactly as
 * the character arrives — so it reads as one thing changing, not two stacked.
 *
 * ⚠️ Ambient doesn't mean nearly invisible. It means quiet, centred, and
 * clearly deliberate — small and dim in a large empty area reads as a
 * rendering artifact rather than as anything anybody chose.
 *
 * ⚠️ A flat silhouette, not the artwork, because of dark mode: Blottie's body
 * is #2E2E33 and the panel in dark mode is #151419, so the character is very
 * nearly invisible on the surface it lives on. `brightness-0` flattens the PNG
 * to a solid shape and `dark:invert` flips it light, so one asset reads on
 * both grounds.
 *
 * ⚠️ Nothing renders under reduced motion. Decorative loops stop and signals
 * don't, the split the consolidated block in globals.css already draws — this
 * is the decorative half, so it goes entirely rather than freezing into a
 * stray picture parked in the middle of a panel.
 */

/**
 * One beat: a single blot-to-Blottie-and-back cycle.
 *
 * ⚠️ Slow on purpose, and eight seconds is a floor rather than a preference:
 * the read runs 50 to 90 seconds, so this repeats six to eleven times in front
 * of one person. Anything brisk enough to be interesting on the first pass is
 * irritating by the fifth.
 */
const BEAT = 8;

/** Three, so a single wait never shows the same character twice. */
const CAST = ["/blottie/coffee.png", "/blottie/chart.png", "/blottie/tilting.png"];

/**
 * ⚠️ The blob is turned, not morphed, a robustness choice: animating
 * `border-radius` between two eight-value strings depends on the interpolator
 * parsing both the same way, and snaps instead of easing when it doesn't. A
 * fixed asymmetric radius rotated slowly is indistinguishable from a morph to
 * the eye and can't fail that way.
 */
const BLOB_RADIUS = "58% 42% 47% 53% / 44% 55% 45% 56%";

/**
 * Company for the main blot, placed with `left`/`top` against the 128px box.
 *
 * ⚠️ Positioned, not transformed. A percentage in `x`/`y` resolves against the
 * element's own size, so "-118%" on a 26px dot is 30px, not the wide scatter
 * it reads as — every satellite would huddle against the blob. And animating
 * `y` from a percentage to a `calc()` doesn't interpolate: it snaps rather
 * than eases, or does nothing at all. `left`/`top` are static and against the
 * box, the drift is plain pixels, and neither can be misread.
 */
const SATELLITES = [
  { left: "-46%", top: "6%", size: 26, dur: 9, radius: "42% 58% 63% 37% / 45% 38% 62% 55%" },
  { left: "98%", top: "-16%", size: 16, dur: 11, radius: "63% 37% 55% 45% / 38% 62% 38% 62%" },
  { left: "112%", top: "60%", size: 34, dur: 7, radius: "51% 49% 38% 62% / 60% 41% 59% 40%" },
  { left: "-38%", top: "76%", size: 20, dur: 13, radius: "45% 55% 42% 58% / 55% 44% 56% 45%" },
];

/**
 * ⚠️ One shared shape for the handover, and both halves must keep it: the blob
 * fades down over exactly the window the character fades up through.
 * Drifting these apart turns the transformation back into a crossfade of two
 * unrelated things.
 */
const HANDOVER = [0, 0.58, 0.7, 0.9, 1];

export default function BlottieTrail() {
  const reduced = useReducedMotion();
  if (reduced) return null;

  return (
    <div
      // ⚠️ Hidden from screen readers and the tab order: it says nothing a
      // reader needs, and the checklist above announces every real event already.
      aria-hidden="true"
      // `flex-1` so it claims exactly the space the report has not arrived in
      // yet, and `pointer-events-none` so it can never eat a click meant for the
      // report that replaces it.
      className="pointer-events-none relative flex min-h-0 flex-1 select-none items-center justify-center overflow-hidden"
    >
      <div className="relative h-32 w-32">
        {SATELLITES.map((s) => (
          <span
            key={s.left + s.top}
            className="absolute"
            style={{ left: s.left, top: s.top, width: s.size, height: s.size }}
          >
            {/* Each on its own duration so the group never falls into step. Four
                things pulsing in unison reads as a mechanism. Four drifting out
                of phase reads as ink sitting in water. */}
            <motion.span
              className="block h-full w-full bg-ink"
              style={{ borderRadius: s.radius }}
              animate={{
                y: [0, -10, 0],
                opacity: [0.05, 0.13, 0.05],
                scale: [0.9, 1.06, 0.9],
              }}
              transition={{ duration: s.dur, repeat: Infinity, ease: "easeInOut" }}
            />
          </span>
        ))}

        {/* The blot itself: always there, dimming only while the character is
            standing in for it. */}
        <motion.span
          className="absolute inset-0 bg-ink"
          style={{ borderRadius: BLOB_RADIUS }}
          animate={{
            rotate: 360,
            scale: [1, 1.05, 0.98, 1],
            opacity: [0.14, 0.14, 0.03, 0.03, 0.14],
          }}
          transition={{
            // One slow turn, deliberately not a multiple of the beat, so the
            // shape never appears to reset when the character comes and goes.
            rotate: { duration: 44, repeat: Infinity, ease: "linear" },
            scale: { duration: BEAT * 2, repeat: Infinity, ease: "easeInOut" },
            opacity: { duration: BEAT, times: HANDOVER, repeat: Infinity, ease: "easeInOut" },
          }}
        />

        {/* ⚠️ One at a time, handed off by `repeatDelay`: each character owns
            one beat in three, so the cast rotates without two ever being on
            screen, and the blot dips exactly as often as a character appears. */}
        {CAST.map((src, i) => (
          <motion.img
            key={src}
            src={src}
            alt=""
            /* ⚠️ `brightness-0` as a class, not an inline `filter`: Tailwind
               composes its filter utilities through CSS variables into one
               `filter` declaration, so an inline `filter: brightness(0)` would
               overwrite the whole thing and silently discard `dark:invert`
               beside it — precisely the case where the character goes invisible. */
            className="absolute inset-0 m-auto h-28 w-auto brightness-0 dark:invert"
            initial={{ opacity: 0, scale: 0.82 }}
            animate={{
              opacity: [0, 0, 0.3, 0.3, 0],
              // Settles up out of the blot rather than fading in on the spot.
              scale: [0.82, 0.82, 1, 1, 0.94],
            }}
            transition={{
              duration: BEAT,
              times: HANDOVER,
              repeat: Infinity,
              repeatDelay: BEAT * (CAST.length - 1),
              delay: BEAT * i,
              ease: "easeInOut",
            }}
          />
        ))}
      </div>
    </div>
  );
}
