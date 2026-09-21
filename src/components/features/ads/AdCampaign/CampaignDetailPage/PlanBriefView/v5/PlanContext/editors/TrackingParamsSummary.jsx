"use client";

import { getPlanUrlParams } from "@/lib/ads/plan/trackingParams";

/**
 * A template value with its tokens written out in words.
 *
 * {campaign} resolves at push to the Meta campaign name, so a single combined
 * campaign shows the real one; a split plan suffixes each campaign ("— Testing"
 * / "— Scaling"), so it stays generic rather than naming one of the two.
 *
 * ⚠️ THE REST ARE META'S MACROS AND ARE SUBSTITUTED BY META, NOT BY US. They are
 * stored and shown as the literal {{...}} string, which is correct — the value
 * only exists once an ad renders. Saying so in words is the whole job of this
 * component: a row reading "{{ad.id}}" looks like a bug to anyone who has not
 * read Meta's docs.
 */
function displayValue(value, campaignName) {
  return String(value ?? "")
    .replaceAll("{campaign}", campaignName || "the campaign name")
    .replaceAll("{ad}", "this ad's Meta id")
    .replaceAll("{{ad.id}}", "this ad's Meta id")
    .replaceAll("{{placement}}", "where the ad was seen")
    .replaceAll("{{site_source_name}}", "which app it was seen in");
}

/**
 * The rows as they will actually be sent, in words.
 *
 * ⚠️ IT DROPS WHAT THE PUSH DROPS. resolveUrlParams trims the key, skips a row
 * whose value resolves to empty and keeps the first of a duplicated key — so a
 * legend that merely filtered on a truthy key could print a row Meta will never
 * see, and a blank one at that (`utm_term =` with nothing after it). A legend
 * that does not match the wire is worse than no legend.
 */
function toDisplayRows(planData, campaignName) {
  const out = [];
  const seen = new Set();
  for (const r of getPlanUrlParams(planData)) {
    const key = String(r?.key ?? "").trim();
    const value = displayValue(r?.value, campaignName).trim();
    if (!key || !value || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, value });
  }
  return out;
}

/**
 * The tracking parameters, read-only, under the Tracking row.
 *
 * The row's "6 parameters" on its own doesn't say WHICH six, so the one place
 * that records what ships on every link has to spell them out underneath.
 *
 * ⚠️ IT IS A SUNKEN BLOCK, NOT A CARD AND NOT A FIELD. Loose under the control
 * it read as stray body text — six mono keys and six English phrases at the
 * same altitude as the settings above them, with nothing saying where the
 * legend started or stopped. `card` was not available to fix that: on these
 * pages a filled, outlined box means "you type here" (see DrawerField), and an
 * input is the one thing this must not look like. `sand` runs the other way
 * down the ramp — recessed, the tone the chat and page ground use — so the
 * legend reads as a note cut INTO the form rather than another control on it.
 *
 * ⚠️ THE `=` IS A RAIL, NOT A CHARACTER IN A SENTENCE. Keys are 10–16
 * characters, so inline `key = value` left every value starting at a different
 * x and the column could only be read one row at a time. A max-content key
 * column with the `=` pushed to its right edge gives the values one edge to
 * scan down, which is the entire reason to set a legend as a table.
 */
export default function TrackingParamsSummary({ planData, campaignName }) {
  const rows = toDisplayRows(planData, campaignName);
  if (!rows.length) return null;

  return (
    <div className="rounded-lg border border-slate/15 bg-sand px-3 py-2.5">
      <p className="mb-2 text-[10px] uppercase tracking-wide text-slate">What each one carries</p>

      <dl className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5">
        {rows.map((r) => (
          <div key={r.key} className="contents">
            <dt className="flex items-baseline justify-between gap-2 font-mono text-[11px] text-slate">
              <span className="min-w-0 truncate">{r.key}</span>
              <span aria-hidden="true" className="text-slate/50">=</span>
            </dt>
            <dd className="min-w-0 break-words text-[12.5px] leading-snug text-ink">
              {r.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* ⚠️ ONE SET SERVES EVERY AD, AND THIS IS WHERE THAT GETS SAID. The line
          here used to read "Locked now that it is live" on a draft that was not
          live and whose editor opened on click — a caption contradicting the
          chevron six pixels above it. What is true on every plan is that
          editing this changes the tracking on all of its ads, which is worth
          knowing BEFORE the edit rather than on ad four, so it is not
          conditional on anything. */}
      <p className="mt-2.5 border-t border-slate/15 pt-2 text-[11.5px] leading-snug text-slate">
        Every ad in this campaign carries this same set.
      </p>
    </div>
  );
}
