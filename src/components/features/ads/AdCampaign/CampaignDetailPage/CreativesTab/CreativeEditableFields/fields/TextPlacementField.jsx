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
 * ⚠️ The switch shows what will actually ship, not a stored preference. Most
 * ads have nothing stored: the plan's setting rules, or failing that the ad's
 * own copy, and the answer can differ per ad because the copy does. The
 * resolver push runs is the same one that runs here, so the switch can't lie.
 *
 * Flipping it makes it the owner's call for this ad, which outranks
 * everything. "Back to Blot's call" clears it again — a separate control,
 * because a switch cannot say three things.
 *
 * ⚠️ THE EXPLANATION LIVES BEHIND THE "i", AND THE ROW IS JUST THE SWITCH.
 * Four lines of Meta's own prose and a second paragraph of Blot's reasoning
 * made one optional toggle the tallest thing on the ad — an owner scrolling to
 * their copy had to read an essay about a feature that is off.
 *
 * ⚠️ AND IT IS NOT META'S WORDING ANY MORE. Ads Manager spends three clauses
 * on "allow text to swap between fields, such as showing your headline as
 * primary text"; the one sentence below says the same thing and adds the part
 * Meta leaves out, which is that nothing new gets written. Blot's own call
 * stays attributed underneath, because a ruling has to say whose it is.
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

  const info = (
    <>
      <span className="block">
        Meta may show a line you wrote for one slot in another, like putting your
        headline where the main text goes. It only moves the words you wrote and never
        writes new ones.
      </span>
      {resolved.reason && (
        <span className="mt-2 block border-t border-silver pt-2">
          <span className="font-medium text-ink">
            {resolved.decidedBy === "user" ? "Your call:" : "Blot’s call:"}
          </span>{" "}
          {resolved.reason}
        </span>
      )}
    </>
  );

  return (
    <FieldShell label="Optimize text per person" info={info} as="div" saving={busy}>
      <div className="flex items-center gap-3">
        <Toggle
          checked={checked}
          disabled={busy}
          onChange={(next) => save(next)}
          label="Optimize text per person"
        />
        <span className="text-[12px] text-slate">{checked ? "On" : "Off"}</span>
        {/* ⚠️ THE ONLY WORDS THAT STAYED ARE AN ACTION, NOT AN EXPLANATION, AND
            ONLY ONCE THERE IS SOMETHING TO UNDO. Without it an owner who flips
            the switch has no way back to Blot deciding per ad — the switch
            itself cannot say three things. */}
        {own && (
          <button
            type="button"
            onClick={() => save(null)}
            disabled={busy}
            className="text-[12px] text-plum hover:underline disabled:opacity-50"
          >
            Back to Blot&rsquo;s call
          </button>
        )}
      </div>
    </FieldShell>
  );
}
