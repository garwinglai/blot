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
 */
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
      info="Lets Meta show one of this ad's lines in a different slot, such as your headline as the primary text. It never rewrites the words."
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
        <div className="min-w-0 flex-1 text-[12px] leading-snug">
          <span className="text-ink/70">{resolved.reason}</span>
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
        </div>
      </div>
    </FieldShell>
  );
}
