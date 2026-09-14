"use client";

/**
 * The two pictures the read was written from.
 *
 * ⚠️ These use the capture URLs in `shot_sources`, not the stored shots. The
 * signed-in panel's SectionShot route needs an audit id and a user folder, and
 * neither exists before signup.
 *
 * Each frame crops to the first screen at its own device's aspect ratio. A
 * full-page capture scaled to fit is an unreadable ribbon, and a phone capture in
 * a landscape box gets upscaled and cropped to its nav bar.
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
