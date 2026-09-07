"use client";

/**
 * The logo and the palette Blot pulled off their site.
 *
 * ⚠️ THE FASTEST PROOF ON THE WHOLE PANEL, WHICH IS WHY IT SITS AT THE TOP.
 * Everything else in the brand kit is text Blot wrote about them, and text takes
 * reading before it can be judged. Their own logo and their own two colours are
 * checked in a glance — right or wrong, no reading required. It is the moment
 * the read stops being a claim.
 *
 * ⚠️ THE HEX IS PRINTED, NOT JUST SWATCHED. A colour chip alone invites "close
 * enough"; the value beside it is checkable against whatever they actually use,
 * and it is the thing they would paste to a designer.
 *
 * ⚠️ NOTHING HERE IS EDITABLE YET, AND THAT IS A GAP RATHER THAN A DECISION.
 * Colours and logos live in `branding` and the `assets` bucket, both of which
 * need a user id to write to — there is nothing behind them to save into before
 * signup. The text fields below this ARE editable, so the difference is visible.
 * Once claimed, both become editable in Brand Kit.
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

export default function LeadBrandMarks({ logoUrl, colors = [] }) {
  /**
   * ⚠️ DEDUPED HERE AS WELL AS AT THE SOURCE, AND THIS HALF IS THE ONE THAT
   * MATTERS TODAY. The swatches are keyed by hex, so a palette holding the same
   * colour twice is two React children with the same key — which is not a
   * cosmetic complaint, it throws. Live on lululemon.com, whose primary and
   * secondary are both #C8102E.
   *
   * mergeColors no longer produces that pair, but `brand.analysis.colors` is
   * STORED on the lead row: every lead captured before that fix still carries it
   * and would still crash this panel. A fix that only lives upstream leaves the
   * rows that already exist broken.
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
  if (!logoUrl && !palette.length) return null;

  /**
   * items-start, not items-center: the palette carries a line of caption under
   * it now, so centring floated the logo halfway down its column and pulled
   * "Your logo" out of line with "Your colours". The two labels are the
   * alignment the eye actually uses here.
   */
  return (
    <div className="mb-6 flex flex-wrap items-start gap-x-8 gap-y-4 rounded-lg border border-silver/30 bg-raised p-4">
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
          {/* ⚠️ IT SAYS WHERE THESE CAME FROM AND THAT THEY ARE NOT FINAL. A
              palette presented without either reads as a decision Blot has made
              about their brand, so a wrong pick lands as "it got my brand wrong"
              rather than as "it read my page". Naming the source makes a wrong
              swatch checkable instead of insulting, and saying it is changeable
              removes the only reason to argue with it here — there is nothing to
              save into before signup, so this is the one place the gap has to be
              spoken rather than shown. */}
          <p className="mt-2.5 max-w-[34ch] text-[11.5px] leading-snug text-slate">
            The colours used most on your page. You can change them in the app.
          </p>
        </div>
      )}
    </div>
  );
}
