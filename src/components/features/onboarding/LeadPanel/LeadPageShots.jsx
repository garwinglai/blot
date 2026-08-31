"use client";

/**
 * The two pictures the read was written from.
 *
 * ⚠️ THE CAPTURE URLS, NOT THE STORED SHOTS. The signed-in panel renders through
 * SectionShot, which fetches `/api/landing-page/audits/{id}/shot` — an
 * authenticated route, against a row in the page-shots bucket keyed by user
 * folder. Before signup there is no audit id and no folder, so neither exists.
 * What does exist is `shot_sources`: the two full-page captures on the scrape
 * host, which are plain images anyone can load. Same evidence, different door.
 *
 * ⚠️ WHY IT MATTERS THAT THEY ARE HERE AT ALL. The visitor is being told what is
 * wrong with a page, by something that has never shown them it looked. Seeing
 * their own homepage rendered on a phone and a desktop is the difference between
 * a verdict and a claim — and it is the same reason the audit keeps its
 * screenshots for thirty days after signup.
 *
 * ⚠️ THE TOP OF THE PAGE, NOT THE WHOLE THING. A full-page capture runs to
 * five thousand pixels; scaled to fit it is an unreadable ribbon. Each frame
 * crops to the first screen, which is the one that decides whether anybody
 * scrolls and what nearly every finding is about anyway.
 *
 * ⚠️ EACH DEVICE GETS ITS OWN SHAPE, AND THAT IS THE WHOLE FIX. The captures are
 * 360x5008 and 1920x5689 — a phone-width ribbon and a desktop-width one. Both
 * used to go into the same landscape box at `w-full`, which UPSCALED the phone
 * capture about twice its size and cropped it to roughly the top 130 pixels: the
 * announcement bar and three nav icons at cartoon scale, which read as a broken
 * screenshot rather than as their homepage. The desktop one looked fine in the
 * same box only because 1920 was being scaled DOWN.
 *
 * The frames are viewport aspect ratios, not pixel sizes, so each shows its own
 * first screen at whatever width the column happens to be and neither is ever
 * enlarged past its capture. The phone tile being tall and narrow next to a wide
 * short desktop one is the honest shape of the comparison — same reasoning as
 * FirstScreen in the signed-in report, which matches heights for the same cause.
 */

/**
 * The device frames. 360x640 and 1920x1080 are the capture width against a
 * realistic screen height, so the crop lands where the fold does.
 */
const FRAME = {
  phone: "aspect-[360/640]",
  desktop: "aspect-[1920/1080]",
};

function Shot({ src, label, frame }) {
  if (!src) return null;
  return (
    <figure className="min-w-0">
      <div className={`${frame} overflow-hidden rounded-md border border-silver/40 bg-paper`}>
        {/* A stranger's own capture host, so there is no domain to whitelist in
            next.config ahead of time — a plain img, not next/image. */}
        <img
          src={src}
          alt={label}
          loading="lazy"
          className="h-full w-full object-cover object-top"
        />
      </div>
      <figcaption className="mt-1.5 text-[11px] text-slate">{label}</figcaption>
    </figure>
  );
}

/**
 * @param {object} props
 * @param {object} props.audit
 * @param {boolean} [props.heading]  false when a caller already wrote one above it —
 *   the free tools nest these under "Above the fold", and two headings over one pair
 *   of pictures reads as two sections with nothing between them.
 */
export default function LeadPageShots({ audit, heading = true }) {
  const sources = audit?.shot_sources || {};
  const mobile = sources.mobile || audit?.screenshot_url || null;
  const desktop = sources.desktop || null;
  if (!mobile && !desktop) return null;

  return (
    <section>
      {heading && (
        <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-ink">
          What Blot looked at
        </h3>
      )}
      {/* Narrow column for the phone, wide for the desktop, and `items-start` so
          the taller phone tile does not stretch the desktop one to match it. */}
      <div className="grid grid-cols-1 items-start gap-4 @[30rem]:grid-cols-[1fr_2fr]">
        <Shot src={mobile} label="Your page on a phone" frame={FRAME.phone} />
        <Shot src={desktop} label="Your page on a desktop" frame={FRAME.desktop} />
      </div>
    </section>
  );
}
