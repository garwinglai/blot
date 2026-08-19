/**
 * Record a proof point the advertiser has told Blot they can stand behind.
 *
 * ⚠️ THE FAILURE THIS ANSWERS. Roughly one in six winning SaaS ads leads with
 * third-party proof — Zapier's G2 badge, NordPass's "5,450+ businesses" beside SOC 2
 * and ISO 27001, monday.com's "4,000+ HSBC employees" — and Blot could not make one,
 * because it had no way to know whether an advertiser had anything true to put in it.
 * The menu had no entry for the format at all.
 *
 * ⚠️ WHY IT IS A WRITE AND NOT A PROMPT. The alternative to storing what the owner
 * says is asking the model to remember it, and a model asked for a customer count
 * with nothing in front of it writes one. A fabricated statistic in a paid ad is the
 * invented review in a new costume: rendered perfectly, false in the sentence, and
 * invisible to a validity gate that only checks pixels. So the proof register is
 * gated on this table having something in it, exactly as the testimonial register is
 * gated on a real review existing.
 *
 * Lives on branding.ad_guidance beside the synthetic-people consent, because a
 * credential describes the ADVERTISER and not one campaign. Asking again next month
 * would be "ask exactly once" broken in a new place.
 *
 * ⚠️ MOST ADVERTISERS HAVE NOTHING, and that is a fine answer. Owner's steer,
 * 2026-08-19: "it's likely users don't have customer testimonials, so if there isn't,
 * Blot should let the user decide what to do and go from there." Nothing here blocks
 * a campaign — no proof simply routes it around the proof shot.
 */

import { tool } from "ai";
import { z } from "zod";
import { PROOF_KEY, PROOF_KINDS, normalizeProofPoint, PROOF_LIMITS } from "@/lib/ads/creative/proofInventory";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

export function createSaveProofPointTool(ctx) {
  const { supabase, userId } = ctx;

  return tool({
    description:
      "Record a credential this advertiser has told you they can stand behind: a customer "
      + "count, a named customer they may publicly name, a certification, an award or badge, "
      + "a review score, or a measured result. This WRITES what they said, so call it ONLY "
      + "after they have actually told you — in a LATER message than your ask, never in the "
      + "same breath, and never from a website, a guess, or a value proposition. Ask only "
      + "when a shot would genuinely use proof and none is on file; do not run it as a "
      + "checklist. Having none is a perfectly good answer and blocks nothing — the campaign "
      + "simply uses a different kind of picture. Anything recorded here can be set in an ad "
      + "word for word, so it has to be theirs and it has to be true.",
    inputSchema: z.object({
      kind: z.enum(PROOF_KINDS)
        .describe(
          "customer_count for a number of customers or users; named_customer for a customer "
          + "they may name publicly; certification for SOC 2, ISO, HIPAA and the like; badge "
          + "for an award or a G2/Product Hunt placement; rating for a review score; result "
          + "for a measured outcome they can evidence.",
        ),
      claim: z.string()
        .describe(
          "The credential in the owner's own words, copied as they wrote it and short enough "
          + "to set in a picture. Never round a number up, never make it tidier, and never "
          + "combine two of their facts into one line.",
        ),
    }),
    execute: async ({ kind, claim }) => {
      try {
        if (!supabase || !userId) return err("No account in scope.");

        const point = normalizeProofPoint({ kind, claim, stated_at: new Date().toISOString() });
        if (!point) {
          return err(
            `That claim is too short or too long to set in a picture (needs ${PROOF_LIMITS.MIN_CLAIM}`
            + `-${PROOF_LIMITS.MAX_CLAIM} characters). Ask them for the specific figure or name.`,
          );
        }

        // Same row resolution buildBrandKit uses, so what is written is what creative
        // generation will actually read.
        const { data: profile } = await supabase
          .from("business_profiles").select("id")
          .eq("user_id", userId)
          .order("last_scraped_at", { ascending: false, nullsFirst: false })
          .limit(1).maybeSingle();
        if (!profile?.id) return err("No business profile on this account yet.");

        // ⚠️ business_id, NOT business_profile_id. Shipped wrong 2026-08-19 and the
        // failure was silent in the worst way: PostgREST rejects the unknown column,
        // `data` comes back null, and the tool answered "No brand kit on this account
        // yet" — which Blot then reported to the owner as "Confirmed. SOC 2 Type II is
        // saved as a credential." Nothing was written. savePeoplePreference had the
        // right column two files away.
        const { data: branding, error: readErr } = await supabase
          .from("branding").select("id, ad_guidance")
          .eq("business_id", profile.id).maybeSingle();
        // Surfaced, not folded into the not-found case: a schema or permission error
        // reads identically to "no brand kit" once the row is null, and that is how a
        // broken write gets reported to the owner as a success.
        if (readErr) return err(`Could not read the brand kit: ${readErr.message}`);
        if (!branding?.id) return err("No brand kit on this account yet.");

        const existing = Array.isArray(branding.ad_guidance?.[PROOF_KEY])
          ? branding.ad_guidance[PROOF_KEY]
          : [];
        // ⚠️ SAME CLAIM TWICE IS ONE CLAIM. Blot re-asking across campaigns, or the
        // owner repeating themselves, must not stack the frame with duplicates — the
        // register's own text already forbids adding a second point to fill space.
        const isDupe = existing.some(
          (p) => String(p?.claim || "").trim().toLowerCase() === point.claim.toLowerCase(),
        );
        const next = isDupe ? existing : [...existing, point];

        const { error } = await supabase
          .from("branding")
          .update({ ad_guidance: { ...(branding.ad_guidance || {}), [PROOF_KEY]: next } })
          .eq("id", branding.id);
        if (error) return err(error.message);

        return ok({
          recorded: point.claim,
          kind: point.kind,
          already_had_it: isDupe,
          proof_points_on_file: next.length,
          note:
            "This can now be set in an ad word for word, and the proof shot is available for "
            + "this advertiser. Say back what you recorded so they can correct it.",
        });
      } catch (e) {
        return err(e?.message || "Could not record that.");
      }
    },
  });
}
