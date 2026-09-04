/**
 * save_market_preferences — persist the two market facts Blot cannot read and
 * must ASK for: whether the business's listed prices include tax (and at what
 * rate), and which language its ads should be written in.
 *
 * Why these two are asked rather than inferred:
 *
 *   TAX. Break-even CPA is `price × margin`. In Germany a €49 shelf price
 *   includes €7.82 of VAT that belongs to the state, so the real ceiling is
 *   ~25% below what that formula returns and Blot would call a losing campaign
 *   profitable. But a German shop selling B2B may quote ex-VAT, and rates
 *   differ by product category — so a country-keyed default would be confidently
 *   wrong for a real share of businesses. Until the owner answers, the math
 *   stays untaxed (see netOfTax in lib/ads/business/marketProfile.js).
 *
 *   LANGUAGE. Nothing in the creative prompts said which language to write in,
 *   so output was English by luck. Targeting Germany usually means German ads,
 *   but plenty of German brands advertise in English to an international
 *   audience. Asking costs one line; guessing wastes a whole generation.
 *
 * Writes to business_profiles.campaign_defaults.market — a jsonb column that
 * already carries arbitrary top-level keys, so no schema change.
 */

import { tool } from "ai";
import { z } from "zod";
import { bustStrategistCacheForUser } from "@/lib/utils/strategistCache";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

export function createSaveMarketPreferencesTool(ctx) {
  const { supabase, userId } = ctx;

  return tool({
    description:
      "Persist the market answers the USER gave in chat: whether their listed prices include " +
      "tax (VAT/GST) and at what rate, and which language their ad copy should be written in. " +
      "This WRITES the owner's settings, so call it ONLY after they have actually answered — " +
      "never to record your own assumption, and never in the same message you ask. " +
      "Pass only what they answered; omit the rest. Once saved, Blot stops asking, break-even " +
      "math nets out the tax, and creative is generated in the chosen language.",
    inputSchema: z
      .object({
        prices_include_tax: z.boolean().nullable().optional()
          .describe("true if their listed/advertised prices INCLUDE consumption tax (VAT, GST). false if they quote prices before tax. Only pass what the user actually said."),
        tax_rate_pct: z.number().min(0).max(100).nullable().optional()
          .describe("The tax rate as a percent, e.g. 19 for German VAT. Only meaningful with prices_include_tax true. Pass what the user stated, not a rate you looked up."),
        copy_language_code: z.string().min(2).max(5).nullable().optional()
          .describe("ISO 639-1 code for the language ad copy should be written in: 'de' German, 'fr' French, 'es' Spanish, 'it' Italian, 'nl' Dutch, 'pt' Portuguese, 'ja' Japanese, 'en' English. Pass 'en' when the user says keep the ads in English — that is an answer, not a skip."),
        copy_language_name: z.string().min(2).max(40).nullable().optional()
          .describe("The language's English name, e.g. 'German'. Pass it alongside copy_language_code."),
      })
      .refine(
        (v) => v.prices_include_tax != null || v.copy_language_code != null,
        { message: "Pass at least one answer the user actually gave." },
      ),
    execute: async ({ prices_include_tax, tax_rate_pct, copy_language_code, copy_language_name }) => {
      try {
        if (!supabase || !userId) return err("No session to save against.");

        const { data: row, error: readErr } = await supabase
          .from("business_profiles")
          .select("id, campaign_defaults")
          .eq("user_id", userId)
          .maybeSingle();
        if (readErr) return err(`profile lookup failed: ${readErr.message}`);
        if (!row) return err("No business profile yet — finish setting up the brand first.");

        // Read-modify-write. campaign_defaults also holds geo / pixel / audience
        // and a whole-object write would drop them.
        const defaults = row.campaign_defaults && typeof row.campaign_defaults === "object"
          ? row.campaign_defaults : {};
        const market = defaults.market && typeof defaults.market === "object" ? defaults.market : {};
        const next = { ...market };

        if (prices_include_tax != null) {
          next.tax = {
            asked: true,
            inclusive: prices_include_tax === true,
            // A rate only means something for inclusive pricing. Storing one
            // against ex-tax prices would net a price that was already net.
            rate_pct: prices_include_tax === true && tax_rate_pct != null ? tax_rate_pct : null,
          };
        }
        if (copy_language_code != null) {
          next.copy_language = {
            asked: true,
            code: String(copy_language_code).toLowerCase(),
            name: copy_language_name || String(copy_language_code).toUpperCase(),
          };
        }

        const { error: writeErr } = await supabase
          .from("business_profiles")
          .update({ campaign_defaults: { ...defaults, market: next } })
          .eq("user_id", userId);
        if (writeErr) return err(`save failed: ${writeErr.message}`);

        // ⚠️ WITHOUT THIS THE WRITE IS INVISIBLE FOR AN HOUR. campaign_defaults
        // is cached in the strategist context; the next turn would read the old
        // value and ask the same question again.
        try {
          await bustStrategistCacheForUser(supabase, userId, ["business_location"]);
        } catch {
          /* stale for one cycle is survivable; a failed save is not */
        }

        return ok({
          saved: true,
          tax: next.tax || null,
          copy_language: next.copy_language || null,
          note: next.tax?.inclusive
            ? "Break-even and target CPA now work from the price net of tax, so the ceiling is lower than the shelf price implies. Re-run the economics before quoting numbers."
            : undefined,
        });
      } catch (e) {
        return err(e?.message || "save failed");
      }
    },
  });
}
