/**
 * Record whether this advertiser is willing to have a PERSON generated for their
 * ads, when they have no photo of a real one.
 *
 * ⚠️ THE FAILURE THIS ANSWERS. Live 2026-08-15, an event-design studio with no
 * founder photo was assigned the "the person" register, and the pipeline drew a
 * smiling woman in the doorway of a venue over the line "We set up. We take
 * down." She does not exist. The register's own text said "never invent a
 * founder" and lost to 2,800 words of surrounding brief; the validity gate could
 * not help because nothing was misrendered — the picture is flawless and the
 * CLAIM is false, which also makes it the failure a human reviewer is likeliest
 * to wave through.
 *
 * ⚠️ THE ANSWER IS CONSENT, NOT PROHIBITION — owner's call. A generated person is
 * a legitimate choice; deciding it on the advertiser's behalf and never saying so
 * is not. So both answers are valid outcomes and neither blocks the campaign.
 *
 * The preference lives on branding.ad_guidance because it describes the
 * ADVERTISER, not one campaign — asking again next month would be "ask exactly
 * once" broken in a new place. A NO is recorded as explicitly false rather than
 * left blank, so a decline is distinguishable from never having been asked and
 * nobody gets the question twice.
 */

import { tool } from "ai";
import { z } from "zod";
import { SYNTHETIC_PEOPLE_KEY } from "@/lib/ads/creative/resolvePeopleSource";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

export function createSavePeoplePreferenceTool(ctx) {
  const { supabase, userId } = ctx;

  return tool({
    description:
      "Record whether this advertiser is happy for Blot to GENERATE a person for " +
      "their ads when they have no photo of a real one. This WRITES their " +
      "preference, so call it ONLY after they have actually answered — a reply in " +
      "a LATER message than your ask, never in the same breath. Ask only when a " +
      "shot genuinely needs a person and they have no photo on file; do not raise " +
      "it as a routine question. Both answers are fine: yes unlocks the shots that " +
      "depict an owner or practitioner, no simply routes the campaign around them. " +
      "If they say they DO have a photo, point them at the assets panel instead and " +
      "do not call this until they have answered the generate-or-not question.",
    inputSchema: z.object({
      allow_generated_people: z.boolean()
        .describe("TRUE if the user is happy for Blot to generate a person to depict their business. FALSE if they would rather Blot did not — record the decline explicitly so they are never asked again."),
    }),
    execute: async ({ allow_generated_people }) => {
      try {
        if (!supabase || !userId) return err("No account in scope.");

        // Same row resolution buildBrandKit uses, so the preference is written
        // where creative generation will actually read it.
        const { data: profile } = await supabase
          .from("business_profiles").select("id")
          .eq("user_id", userId)
          .order("last_scraped_at", { ascending: false, nullsFirst: false })
          .limit(1).maybeSingle();
        if (!profile?.id) return err("No business profile to save against.");

        const { data: branding } = await supabase
          .from("branding").select("id, ad_guidance")
          .eq("business_id", profile.id).maybeSingle();
        if (!branding?.id) return err("No brand kit to save against.");

        // Merge, never replace: ad_guidance carries lighting and density
        // preferences too, and overwriting the object would silently drop them.
        const guidance = { ...(branding.ad_guidance || {}), [SYNTHETIC_PEOPLE_KEY]: allow_generated_people };
        const { error } = await supabase
          .from("branding").update({ ad_guidance: guidance }).eq("id", branding.id);
        if (error) return err(`Could not save that: ${error.message}`);

        return ok({
          allow_generated_people,
          effect: allow_generated_people
            ? "Shots that depict the owner or practitioner are now available for this advertiser."
            : "Ads will be built without depicting a person as this business. They will not be asked again.",
        });
      } catch (e) {
        return err(e?.message || "Could not save that.");
      }
    },
  });
}
