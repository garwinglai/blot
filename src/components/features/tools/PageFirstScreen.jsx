"use client";

import { useState } from "react";
import LeadPageShots from "@/components/features/onboarding/LeadPanel/LeadPageShots";

/**
 * What a visitor sees before they scroll, on both devices, side by side.
 *
 * ⚠️ THE SAME SECTION THE SIGNED-IN REPORT SHOWS, AND FOR THE SAME REASON. This
 * is the one place the two devices genuinely differ in a way the owner can act
 * on: a phone shows about a third of what a desktop does, so an offer that clears
 * the fold on a laptop can sit entirely below it on the device nearly every ad
 * click comes from. Side by side, not tabs — a comparison you have to flip
 * between is not a comparison.
 *
 * ⚠️ THE POINTS COME BEFORE THE PICTURES. Underneath, they read as captions on two
 * screenshots; above, the screenshots become the evidence for them.
 *
 * ⚠️ THE STORED CROPS FIRST, THE CAPTURE URLS ONLY AS A FALLBACK, AND THE ORDER
 * MATTERS MORE HERE THAN AT /start. Firecrawl's screenshot links die within days
 * while this report is linked from an email and lives for thirty — so a report
 * opened a week after it was sent would say "your price is below the fold" with
 * nothing behind it. The free-tool run persists both renders to its own bucket
 * precisely so that cannot happen; this reads them back through the token-checked
 * route. The raw captures stay as the answer to a failed render or a failed
 * upload, where a full-page ribbon in an aspect frame beats no picture at all.
 */

const SHOT = [
  { viewport: "mobile", label: "On a phone" },
  { viewport: "desktop", label: "On a desktop" },
];

/**
 * ⚠️ HEIGHT-FITTED, NOT WIDTH-FITTED. A phone screen is 640x1344 and a desktop
 * 1024x640; at the same width the phone tile runs four times the height of the
 * desktop one and the section falls off the bottom of the page. At the same
 * height both are whole, and the phone being narrow next to a wide desktop is
 * itself the thing being shown.
 *
 * Removes itself on a 404, which is normal: a render can fail for one viewport
 * and succeed for the other, and a broken-image icon under a real finding reads
 * as the whole report being broken.
 */
function Crop({ token, viewport, label }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <figure className="flex h-full min-w-0 flex-col items-center">
      {/* A plain <img>: the URL carries a live credential, and routing a
          credentialed URL through next/image would put a stranger's page in a
          shared cache. */}
      <img
        src={`/api/tools/shot?token=${encodeURIComponent(token)}&viewport=${viewport}&section=1`}
        alt={label}
        loading="lazy"
        onError={() => setFailed(true)}
        className="block min-h-0 w-auto flex-1 rounded-md border border-silver object-contain"
      />
      <figcaption className="mt-1.5 shrink-0 text-[11px] text-slate">{label}</figcaption>
    </figure>
  );
}

export default function PageFirstScreen({ token, result }) {
  const findings = Array.isArray(result?.findings) ? result.findings : [];
  const fold = findings.filter((f) => f.section === 1);

  const stored = result?.shot_paths || {};
  const cropped = !!token && !!(stored.mobile?.path || stored.desktop?.path);
  const captured = !!(result?.shot_sources?.mobile || result?.shot_sources?.desktop || result?.screenshot_url);
  if (!cropped && !captured) return null;

  return (
    <section>
      <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-ink">
        Above the fold
      </h3>
      <p className="mb-2.5 text-[12.5px] leading-snug text-slate">
        A phone shows about a third of what a desktop does. Anything that has to be seen belongs here.
      </p>

      {fold.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {fold.map((f, i) => (
            <li key={i} className="flex gap-2 text-[13.5px] leading-snug text-ink/80">
              <span className="shrink-0 text-slate" aria-hidden="true">·</span>
              <span>{f.action || f.issue}</span>
            </li>
          ))}
        </ul>
      )}

      {cropped ? (
        // 380px. Big enough to read the headline and see where the button sits,
        // which is what makes the phone-versus-desktop difference legible rather
        // than merely stated.
        <div className="flex h-[380px] items-start justify-center gap-4">
          {SHOT.map(({ viewport, label }) => (
            <Crop key={viewport} token={token} viewport={viewport} label={label} />
          ))}
        </div>
      ) : (
        // ⚠️ NEEDS THE @container, AND IT IS NOT DECORATION. LeadPageShots lays
        // its two frames out with a container query, which resolves against the
        // nearest container ancestor — inside a panel there is always one, on a
        // plain public page there is not, and without this the desktop capture
        // never moves out of a single stacked column.
        <div className="@container">
          <LeadPageShots audit={result} heading={false} />
        </div>
      )}
    </section>
  );
}
