/**
 * HeroBackground - soft warm glow for the landing hero.
 * A single low-opacity radial anchored at the bottom center: warm apricot core
 * with a faint plum mid-tone, fading fully to transparent so the paper shows
 * through. Kept subtle on purpose — a glow that grounds the CTA, not a blob.
 */
export default function HeroBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 82% 66% at 50% 104%, rgba(244,167,152,0.58) 0%, rgba(187,168,207,0.36) 34%, rgba(244,167,152,0.16) 56%, transparent 76%)",
        }}
      />
    </div>
  );
}
