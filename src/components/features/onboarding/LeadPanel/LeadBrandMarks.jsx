"use client";

/**
 * The logo and the palette Blot pulled off their site.
 *
 * ⚠️ The fastest proof on the whole panel, which is why it sits at the top.
 * Everything else in the brand kit is text Blot wrote about them, which takes
 * reading before it can be judged. Their own logo and colours are checked in a
 * glance — right or wrong, no reading required.
 *
 * ⚠️ The hex is printed, not just swatched: a colour chip alone invites "close
 * enough", while the value beside it is checkable against whatever they
 * actually use, and is the thing they'd paste to a designer.
 *
 * Nothing here is editable before signup: colours and logos live in `branding`
 * and the `assets` bucket, both of which need a user id to write to. Once
 * claimed, all of it is editable in Brand Kit.
 */

function Swatch({ hex }) {
  if (!hex) return null;
  return (
    <div className="flex items-center gap-2">
      <span
        className="h-8 w-8 shrink-0 rounded-md border border-silver/50"
        style={{ backgroundColor: hex }}
        aria-hidden="true"
      />
      <span className="font-mono text-[12px] uppercase text-slate">{hex}</span>
    </div>
  );
}

export default function LeadBrandMarks({ logoUrl, colors = [], fonts = [] }) {
  /**
   * ⚠️ Deduped here as well as at the source. The swatches are keyed by hex, so
   * a palette holding the same colour twice is two React children with the
   * same key, which throws rather than just looking wrong — as on
   * lululemon.com, whose primary and secondary are both #C8102E.
   *
   * mergeColors dedupes on the way in now, but `brand.analysis.colors` is
   * stored on the lead row, so any older row can still carry a duplicate pair
   * and would still crash this panel without the dedupe here too.
   *
   * Case and hash insensitive, matching the rule mergeColors uses, so the two
   * halves cannot disagree about what a duplicate is.
   */
  const seen = new Set();
  const palette = (Array.isArray(colors) ? colors : [])
    .filter((hex) => {
      if (!hex) return false;
      const key = String(hex).toLowerCase().replace("#", "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
  // Firecrawl reports a family per role (body, heading), so one font is often listed twice.
  const typefaces = [...new Set((Array.isArray(fonts) ? fonts : []).filter((f) => typeof f === "string" && f))].slice(0, 3);
  // Under its own "Your Brand" heading now, so nothing found says so rather than
  // leaving a heading over an empty space.
  if (!logoUrl && !palette.length && !typefaces.length) {
    return <p className="text-sm text-slate">I could not pick up a logo or colours from your site. You can add them in the app.</p>;
  }

  /**
   * items-start, not items-center: the palette carries a line of caption under
   * it now, so centring floated the logo halfway down its column and pulled
   * "Your logo" out of line with "Your colours". The two labels are the
   * alignment the eye actually uses here.
   */
  return (
    <div className="flex flex-wrap items-start gap-x-8 gap-y-4 rounded-lg border border-silver/30 bg-raised p-4">
      {logoUrl && (
        <div>
          <p className="mb-2 text-[11px] uppercase tracking-wide text-slate">Your logo</p>
          {/* Their own CDN, so there is no host to whitelist in next.config
              ahead of time. Hidden on error rather than showing a broken frame:
              a missing logo is not worth a visible failure. */}
          <img
            src={logoUrl}
            alt="Your logo"
            className="h-9 max-w-[180px] object-contain"
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
        </div>
      )}

      {palette.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] uppercase tracking-wide text-slate">Your colours</p>
          <div className="flex flex-wrap gap-4">
            {palette.map((hex) => <Swatch key={hex} hex={hex} />)}
          </div>
          {/* ⚠️ Says where these came from and that they're not final. A palette
              presented without either reads as a decision Blot made about their
              brand, so a wrong pick lands as "it got my brand wrong" rather than
              "it read my page". Naming the source makes a wrong swatch
              checkable instead of insulting. */}
          <p className="mt-2.5 max-w-[34ch] text-[11.5px] leading-snug text-slate">
            The colours used most on your page. You can change them in the app.
          </p>
        </div>
      )}

      {typefaces.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] uppercase tracking-wide text-slate">Your fonts</p>
          <p className="text-sm text-ink">{typefaces.join(", ")}</p>
        </div>
      )}
    </div>
  );
}
