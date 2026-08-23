/*
 * The web behind the fold.
 *
 * A spider web, not a lattice: spokes fanning from an anchor off the top-right
 * corner, and rings strung between them that SAG inward the way silk does under
 * its own weight. Both halves matter. The spokes and rings are the order — you
 * can see at a glance that it is one structure built from one point — and the
 * jitter in every angle, radius and sag is the disorder that keeps it from
 * reading as a diagram of a web.
 *
 * ⚠️ THIS REPLACED TWO repeating-linear-gradients, and it had to. A CSS gradient
 * mesh can only ever be a perfect grid: one angle everywhere, one period
 * everywhere, no centre and no sag. That is exactly the "perfect squares" this
 * is not supposed to be, and no amount of tuning opacity or period gets a
 * gradient to fan or curve. The cost of the swap is real — this is geometry
 * where that was eight lines of CSS — and it is the only way to get a form that
 * has a middle.
 *
 * ⚠️ THE GEOMETRY IS DETERMINISTIC AND MUST STAY THAT WAY. Every wobble comes
 * from a seeded PRNG evaluated once at module scope, so the server and the
 * client draw the identical web. Math.random() here would be a hydration
 * mismatch on every load — React would render one web on the server, a different
 * one in the browser, and warn about it. Change SEED to get a different web;
 * never change the source of the numbers.
 *
 * The anchor sits just OFF the top-right corner rather than on screen. Centred,
 * the rings close into concentric circles and the whole thing reads as a target
 * — a graphic with a subject, competing with the headline. Anchored off-canvas
 * the reader gets a corner of a much larger web, which is structure without a
 * focal point, which is what a background is allowed to be.
 */

// Drawn in this box and scaled to cover, so the numbers below are a convenient
// coordinate space rather than pixels on anyone's screen.
const VB = { w: 1000, h: 700 };

// Off the corner, in the direction the sweep is strongest, so the dense middle
// of the web lands where the mask lets the most through.
//
// ⚠️ THE HUB AND THE SWEEP ARE ONE DECISION. Move the hub and the sweep angle
// has to move with it, or the densest part of the web ends up under the faded
// end of the mask and the whole thing goes quiet exactly where it should be
// strongest. They were mirrored together when this flipped from left to right.
const CX = VB.w + 60;
const CY = -80;

// ⚠️ COUNTS AND OPACITY WERE RAISED TOGETHER when this stopped being a gradient
// mesh, and the reason is coverage. The old lattice put a line every 34px in two
// directions and touched 4.5% of the pixels in a sample; a web is radial, so the
// same visual weight needs more strands and darker silk to land in the same
// place. 16/9 at 11% measured 2.0% coverage and read markedly fainter than the
// lattice it replaced, even though the strands themselves were nearly as dark.
//
// 24 radials and 14 rings is also just closer to the real thing — an orb weaver
// spins 20 to 40 radials — so density here buys accuracy as well as presence.
const SPOKES = 24;
const RINGS = 14;
const SEED = 20260823;

// mulberry32 — a few lines, uniform enough for jitter, and completely
// reproducible from the seed. The point is not statistical quality, it is that
// the same web comes out every time.
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(SEED);
const jitter = (amount) => 1 + (rand() - 0.5) * amount;

// Spokes fan across rather more than a quarter turn, because the anchor is at a
// corner and a full 360 would spend most of its spokes off-canvas. The angles
// are evenly divided and then nudged, so no two gaps match but none collapses.
const ANGLES = Array.from({ length: SPOKES }, (_, i) => {
  const t = i / (SPOKES - 1);
  return (-0.12 + t * 1.34) * Math.PI * jitter(0.06);
});

// Radii grow faster than linearly, the way a real web's rings open up as they
// leave the hub. Each ring also wobbles as a whole, so the spacing is never
// twice the same.
const RADII = Array.from({ length: RINGS }, (_, k) => {
  const t = (k + 1) / RINGS;
  return 190 + Math.pow(t, 1.35) * 1150 * jitter(0.1);
});

// Note the MINUS on x. That single sign is the horizontal flip: every angle,
// radius and jitter below is untouched, and the whole web mirrors about the
// vertical line through the hub. Rewriting the angle range to fan leftward
// instead would have produced a different web, not the same one reversed, and
// the jitter that makes this one look right would have been rerolled.
const point = (angle, radius) => [
  CX - Math.cos(angle) * radius,
  CY + Math.sin(angle) * radius,
];

const fmt = (n) => Math.round(n * 10) / 10;

// Every ring is one path: a point on each spoke, joined by a quadratic whose
// control point is pulled back toward the hub. That pull IS the sag — straight
// segments between spokes read as a polygon, and a polygon reads as geometry
// rather than as silk.
// ⚠️ RINGS ARE CUT INTO ARCS, and the reason is the animation rather than the
// drawing. Strands fade independently, and a whole ring is not an AREA — it
// sweeps the entire web, so fading one lights up a thin band across everything
// at once and reads as a scan line. An arc occupies one wedge, so a fade lands
// somewhere, which is the point.
//
// The arcs OVERLAP BY ONE POINT. Cut cleanly they would pull apart as their
// opacities diverge and the ring would break into dashes; sharing an endpoint
// means the seam is always covered by whichever neighbour is brighter.
const ARC_SPAN = 7;

const RING_PATHS = RADII.flatMap((radius) => {
  const pts = ANGLES.map((a) => point(a, radius * jitter(0.05)));
  const arcs = [];
  for (let start = 0; start < pts.length - 1; start += ARC_SPAN - 1) {
    const end = Math.min(start + ARC_SPAN - 1, pts.length - 1);
    let d = `M ${fmt(pts[start][0])} ${fmt(pts[start][1])}`;
    for (let i = start + 1; i <= end; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      const pull = 0.1 * jitter(0.5);
      d += ` Q ${fmt(mx + (CX - mx) * pull)} ${fmt(my + (CY - my) * pull)} ${fmt(x1)} ${fmt(y1)}`;
    }
    arcs.push(d);
  }
  return arcs;
});

// Spokes run past the last ring so they leave the frame rather than stopping in
// mid-air, and start out past the hub so there is no knot of converging lines in
// the corner.
const OUTER = RADII[RINGS - 1] * 1.25;
const SPOKE_PATHS = ANGLES.map((a) => {
  const [x0, y0] = point(a, 120);
  const [x1, y1] = point(a, OUTER);
  return `M ${fmt(x0)} ${fmt(y0)} L ${fmt(x1)} ${fmt(y1)}`;
});

// Every strand gets its own cycle and its own head start, so no two are ever at
// the same opacity and nothing anywhere pulses in time with anything else.
//
// ⚠️ THE DELAY IS NEGATIVE ON PURPOSE. A positive delay means every strand sits
// at its starting opacity until its turn comes, so the web arrives uniform and
// only scatters after the longest delay has elapsed — the first ten seconds,
// which is most of the time anyone spends here, would look like the old
// single-layer breathe. Negative delay starts each strand PART WAY THROUGH its
// own cycle, so the very first painted frame is already scattered.
//
// ⚠️ Seeded, like the geometry. Random timings would differ between the server
// render and the client and produce a hydration mismatch on the style attribute.
const timing = () => {
  const duration = 9 + rand() * 15;
  return {
    animationDuration: `${duration.toFixed(2)}s`,
    animationDelay: `-${(rand() * duration).toFixed(2)}s`,
  };
};

const SPOKE_TIMING = SPOKE_PATHS.map(timing);
const RING_TIMING = RING_PATHS.map(timing);

// The visible band runs corner to corner, strongest through the upper right where
// the hub is and gone before the bottom — the opposite diagonal to the aurora
// glow that sits above this layer, so the two never fight for the same part of
// the fold, and the web never lies over the warm gradient where it would read as
// dirt on the screen.
// ⚠️ IT NEVER REACHES FULLY TRANSPARENT BEFORE THE EDGE. This used to end at
// `transparent 86%`, which killed the silk a screen-width short on a wide
// display: the layer was full bleed but the far right had almost no strands in
// it, so the web still looked like it stopped somewhere. The last stop is at
// 100% now and the one before it holds 34%, so the fade is still a fade — the
// hub end is roughly three times the far end — and the web is present corner to
// corner.
const SWEEP =
  "linear-gradient(-115deg, #000 0%, #000 34%, rgba(0,0,0,0.74) 62%, rgba(0,0,0,0.34) 86%, rgba(0,0,0,0.22) 100%)";

export default function HeroWeb() {
  return (
    // aria-hidden and pointer-events-none: it is texture, so it must not be
    // reachable, readable or clickable. The parent clips it.
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ WebkitMaskImage: SWEEP, maskImage: SWEEP }}
    >
      {/* slice, so the web always covers the box and crops rather than
          letterboxing — a background with a visible edge is worse than no
          background. non-scaling-stroke is what keeps the silk a hairline at
          every viewport: without it the slice scale multiplies the stroke and
          the web goes from thread to rope on a wide screen. */}
      <svg
        className="h-full w-full"
        viewBox={`0 0 ${VB.w} ${VB.h}`}
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <g stroke="var(--color-ink)" strokeWidth="1">
          {SPOKE_PATHS.map((d, i) => (
            <path
              key={`s${i}`}
              d={d}
              className="web-strand"
              style={SPOKE_TIMING[i]}
              strokeOpacity="0.15"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {/* Rings a touch fainter than the spokes. In a real web the radials
              are the structural silk and the spiral is the thin catching silk,
              and borrowing that hierarchy is most of why this reads as a web
              rather than as a net. */}
          {RING_PATHS.map((d, i) => (
            <path
              key={`r${i}`}
              d={d}
              className="web-strand"
              style={RING_TIMING[i]}
              strokeOpacity="0.115"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
