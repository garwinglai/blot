"use client";

import { useCallback, useState } from "react";
import { mutate as globalMutate } from "swr";
import { Toggle } from "@/components/ui/Toggle";
import FieldShell from "./FieldShell";
import { resolveTextPlacement } from "@/lib/ads/creative/textPlacement";

/**
 * Meta's "Optimize text per person", for this one ad.
 *
 * It does NOT rewrite anything. It lets Meta show a line in a different slot —
 * the headline shown as the primary text, and back. Meta keeps it in Ads
 * Manager as a switch on the ad, so it is a switch on the ad here.
 *
 * ⚠️ THE SWITCH SHOWS WHAT WILL ACTUALLY SHIP, not a stored preference. Most ads
 * have nothing stored: the plan's setting rules, or failing that the ad's own
 * copy, and the answer can differ per ad because the copy does. Rendering a
 * blank "off" over a decision made elsewhere would be a lie the owner only
 * catches after launch — so the resolver that push runs is the same one that
 * runs here, and the line underneath says who decided and why.
 *
 * Flipping it makes it the OWNER's call for this ad, which outranks everything.
 * "Back to Blot's call" clears it again — a separate control, because a switch
 * cannot say three things.
 *
 * ⚠️ THE DESCRIPTION IS META'S OWN, WORD FOR WORD. It shipped once with only
 * Blot's reasoning under the switch and no explanation of the feature, so
 * someone who knows Ads Manager met different words for the same control and had
 * to work out whether it was the same thing. Same rule as the CTA list: what
 * Meta offers, Blot shows, in Meta's words. Blot's call is a SECOND line below
 * it, attributed, never a replacement for the explanation.
 */

// Verbatim from Ads Manager's own description of this switch.
const META_DESCRIPTION =
  "Turn on this feature to improve ad performance. When there is potential for "
  + "performance improvement, allow text to swap between fields, such as showing "
  + "your headline as primary text.";
export default function TextPlacementField({ planId, adIndex, creative, planPlacement = null, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);

  const own = creative?.text_placement || null;
  const resolved = resolveTextPlacement({
    // Same precedence push uses: this ad's own answer, else the campaign's.
    placement: own || planPlacement,
    messages: (creative?.copy?.primary_texts || []).map((t) => t?.text),
    headlines: (creative?.copy?.headlines || []).map((t) => t?.text),
  });
  const checked = pending ?? resolved.enrol;

  const save = useCallback(async (value) => {
    setBusy(true);
    setPending(value === null ? null : value);
    try {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row_key: "text_placement", value }),
      });
      if (!res.ok) throw new Error("save failed");
      const { draft } = await res.json();
      if (typeof planId === "string") {
        globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
      }
      onSaved?.(draft);
    } catch {
      // Stay put; the next click retries. The copy fields own the loud error
      // surface — a switch that quietly refuses to move is its own signal.
    } finally {
      setBusy(false);
      setPending(null);
    }
  }, [planId, adIndex, onSaved]);

  return (
    <FieldShell
      label="Optimize text per person"
      info="Meta moves the words you wrote between fields. It never writes new ones."
      as="div"
      saving={busy}
    >
      <div className="flex items-start gap-3">
        <Toggle
          checked={checked}
          disabled={busy}
          onChange={(next) => save(next)}
          label="Optimize text per person"
        />
        <div className="min-w-0 flex-1 space-y-1 text-[12px] leading-snug">
          <p className="text-slate">{META_DESCRIPTION}</p>
          <p className="text-ink/70">
            <span className="text-ink font-medium">
              {resolved.decidedBy === "user" ? "Your call:" : "Blot’s call:"}
            </span>{" "}
            {resolved.reason}
            {own && (
              <button
                type="button"
                onClick={() => save(null)}
                disabled={busy}
                className="ml-1.5 text-plum hover:underline disabled:opacity-50"
              >
                Back to Blot&rsquo;s call
              </button>
            )}
          </p>
        </div>
      </div>
    </FieldShell>
  );
}
