"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * The ink, while Blot reads.
 *
 * ⚠️ THIS IS DECORATION AND IT IS ALLOWED TO BE, WHICH IS A NARROW EXCEPTION.
 * The house rule is "motion is evidence, not decoration" — it is why the
 * nav-glow family was retired. The exception already on the books is the mascot:
 * `.blot-color-cycle` was kept because a character is character, not a status
 * claim. This is that same exception and it inherits the same constraint. The
 * checklist above is the status. This carries no count, no bar, no percentage,
 * and it never reacts to a real event. If it starts looking like progress, it is
 * wrong.
 *
 * ⚠️ ONE FOCAL POINT, NOT A FIELD OF PARTICLES. Motes drifting across a large
 * empty area is the single most generic thing a loading screen can do, and this
 * screen is an audition for whether the product has taste. So there is one blot
 * that is clearly the subject, three satellites for company, and nothing else.
 *
 * ⚠️ THE BLOT BECOMES BLOTTIE AND GOES BACK, WHICH IS THE WHOLE IDEA. Blottie is
 * an ink blot with legs, so a blot resolving into the character and dissolving
 * again is the one loading animation this product could run that no other could.
 * The crossfade is counter-weighted — the blob dims exactly as the character
 * arrives — so it reads as one thing changing rather than two things stacked.
 *
 * ⚠️ IT REPLACED A CHARACTER WALKING ACROSS A THIN BAND, which failed for a
 * reason worth keeping: a 40px silhouette at 40% opacity, in a strip at the top
 * of a 600px void, with 9% blots either side of it, read as a rendering artifact
 * rather than as anything anybody chose. Ambient does not mean nearly invisible.
 * It means quiet, centred, and clearly deliberate.
 *
 * ⚠️ A FLAT SILHOUETTE, NOT THE ARTWORK, AND DARK MODE IS WHY. Blottie's body is
 * #2E2E33 and the panel in dark mode is #151419, so the character is very nearly
 * invisible on the surface it lives on. `brightness-0` flattens the PNG to a
 * solid shape and `dark:invert` flips it light, so one asset reads on both
 * grounds — and a silhouette is the more honest picture anyway, given the thing
 * it stands in for is a blot of ink.
 *
 * ⚠️ NOTHING RENDERS UNDER REDUCED MOTION. Decorative loops stop and signals do
 * not: that is the split the consolidated block in globals.css already draws.
 * This is the decorative half, so it goes entirely rather than freezing into a
 * stray picture parked in the middle of a panel.
 */

/**
 * One beat: a single blot-to-Blottie-and-back cycle.
 *
 * ⚠️ SLOW ON PURPOSE, AND EIGHT SECONDS IS A FLOOR RATHER THAN A PREFERENCE. The
 * read runs 50 to 90 seconds, so this repeats six to eleven times in front of one
 * person. Anything brisk enough to be interesting on the first pass is irritating
 * by the fifth. It should be the thing you notice once, watch for a moment, and
 * then stop seeing.
 */
const BEAT = 8;

/** Three, so a single wait never shows the same character twice. */
const CAST = ["/blottie/coffee.png", "/blottie/chart.png", "/blottie/tilting.png"];

/**
 * ⚠️ THE BLOB IS TURNED, NOT MORPHED, AND THAT IS A ROBUSTNESS CHOICE. Animating
 * `border-radius` between two eight-value strings depends on the interpolator
 * parsing both the same way, and it snaps instead of easing when it does not. A
 * fixed asymmetric radius rotated slowly is indistinguishable from a morph to the
 * eye and cannot fail that way. The breathing scale is what sells it.
 */
const BLOB_RADIUS = "58% 42% 47% 53% / 44% 55% 45% 56%";

/**
 * Company for the main blot, placed with `left`/`top` against the 128px box.
 *
 * ⚠️ POSITIONED, NOT TRANSFORMED, AND THE FIRST VERSION GOT THIS WRONG TWICE. A
 * percentage in `x`/`y` resolves against the ELEMENT's own size, so "-118%" on a
 * 26px dot is 30px, not the wide scatter it reads as — every satellite would have
 * huddled against the blob. And the drift animated `y` from a percentage to a
 * `calc()`, which motion cannot interpolate between: it snaps rather than eases,
 * or does nothing at all. `left`/`top` are static and against the box, the drift
 * is plain pixels, and neither can be misread.
 */
const SATELLITES = [
  { left: "-46%", top: "6%", size: 26, dur: 9, radius: "42% 58% 63% 37% / 45% 38% 62% 55%" },
  { left: "98%", top: "-16%", size: 16, dur: 11, radius: "63% 37% 55% 45% / 38% 62% 38% 62%" },
  { left: "112%", top: "60%", size: 34, dur: 7, radius: "51% 49% 38% 62% / 60% 41% 59% 40%" },
  { left: "-38%", top: "76%", size: 20, dur: 13, radius: "45% 55% 42% 58% / 55% 44% 56% 45%" },
];

/**
 * ⚠️ ONE SHARED SHAPE FOR THE HANDOVER, AND BOTH HALVES MUST KEEP IT. The blob
 * fades down over exactly the window the character fades up through. Drifting
 * these apart is what turns a transformation back into a crossfade of two
 * unrelated things.
 */
const HANDOVER = [0, 0.58, 0.7, 0.9, 1];

export default function BlottieTrail() {
  const reduced = useReducedMotion();
  if (reduced) return null;

  return (
    <div
      // ⚠️ HIDDEN FROM SCREEN READERS AND FROM THE TAB ORDER. It says nothing a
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

        {/* ⚠️ ONE AT A TIME, HANDED OFF BY `repeatDelay`. Each character owns one
            beat in three, so the cast rotates without two ever being on screen —
            and because every beat belongs to someone, the blot dips exactly as
            often as a character appears. */}
        {CAST.map((src, i) => (
          <motion.img
            key={src}
            src={src}
            alt=""
            /* ⚠️ `brightness-0` AS A CLASS, NOT AN INLINE `filter`, AND THE TWO
               CANNOT BE MIXED. Tailwind composes its filter utilities through CSS
               variables into one `filter` declaration, so an inline
               `filter: brightness(0)` overwrites the whole thing and silently
               discards the `dark:invert` beside it — precisely the case where the
               character goes invisible. */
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
