/**
 * update_* tools — typed writes to working_draft.user_inputs.
 *
 * Path C uses field-specific update tools instead of a generic
 * update_working_draft so the LLM's intent is auditable per call. Each tool
 * has a Zod schema that validates the payload before persisting; bad shape
 * fails the tool call, which the LLM can recover from.
 *
 * Storage: `conversation.metadata.working_draft.user_inputs[field]`. We use
 * the existing `metadata` JSONB column (no new column) — see the plan's
 * Stage 8 lock. The legacy `working_draft` column (Path B's runStrategist
 * still reads from it) is left alone here; Phase 7 retires it.
 *
 * Read-merge-write pattern is centralized in `patchUserInputs(ctx, patch)`
 * so every tool stays small.
 */

import { tool } from "ai";
import { z } from "zod";
import { emptyWorkingDraft } from "../schema";
import { maybeAutoAckPricing } from "@/lib/strategist/intakeDispatch";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

/**
 * Read current metadata, merge `patch` into working_draft.user_inputs,
 * persist. Initializes working_draft on first write via emptyWorkingDraft().
 * Returns the new draft on success.
 */
async function patchUserInputs(ctx, patch) {
  console.log("[strategist:update]");
  console.dir(patch, { depth: null, colors: true });
  const { data: conv, error: readErr } = await ctx.supabase
    .from("conversations")
    .select("metadata")
    .eq("id", ctx.conversationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (readErr) return { ok: false, error: readErr.message };

  const meta = conv?.metadata || {};
  const draft = meta.working_draft || emptyWorkingDraft();
  const nextDraft = {
    ...draft,
    user_inputs: { ...draft.user_inputs, ...patch },
    updated_at: new Date().toISOString(),
  };

  const { error: writeErr } = await ctx.supabase
    .from("conversations")
    .update({ metadata: { ...meta, working_draft: nextDraft } })
    .eq("id", ctx.conversationId)
    .eq("user_id", ctx.userId);
  if (writeErr) {
    console.warn("[strategist:update] write failed:", writeErr.message);
    return { ok: false, error: writeErr.message };
  }

  return { ok: true, draft: nextDraft };
}

/**
 * Read just the current budget_extraction from working_draft. Used by
 * extract_budget_intent so a partial extraction (e.g. user only mentioned
 * volume target) doesn't blow away earlier signals already captured.
 */
async function readBudgetExtraction(ctx) {
  const { data } = await ctx.supabase
    .from("conversations")
    .select("metadata")
    .eq("id", ctx.conversationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  return data?.metadata?.working_draft?.user_inputs?.budget_extraction || {};
}

/**
 * Read the current confirmed budget_intent so set_budget can merge (preserve
 * prior fields like force_use_past_data) rather than clobber. Mirrors
 * intakeDispatch.readBudgetIntent — the two paths write the same object.
 */
async function readBudgetIntent(ctx) {
  const { data } = await ctx.supabase
    .from("conversations")
    .select("metadata")
    .eq("id", ctx.conversationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  return data?.metadata?.working_draft?.user_inputs?.budget_intent || {};
}

const IntentSchema = z.object({
  primary_kpi: z.string().nullable().optional(),
  target_outcome: z.string().nullable().optional(),
  deadline: z.string().nullable().optional(),
  occasion: z.string().nullable().optional(),
  offer: z.string().nullable().optional(),
});

const BudgetIntentSchema = z.object({
  amount_cents: z.number().int().positive(),
  period: z.enum(["daily", "lifetime", "weekly", "monthly"]),
  duration_days: z.number().int().positive().nullable().optional(),
  start_date: z.string().nullable().optional(),
});

/**
 * Extracted budget intent — every signal Blot saw the user express, structured
 * for `computeBudgetStrategy`'s case classifier. The LLM's job is to populate
 * whatever was actually stated, leaving everything else null. Real strategists
 * respect what was said; this schema captures it so the case classifier can.
 *
 * Seven money shapes, six time shapes, five goal shapes — all optional. Mixed
 * statements are fine: "I have $1k, want 50 customers, 3x ROAS, 14 days" hits
 * stated_total + stated_volume + stated_roas + stated_duration simultaneously.
 */
const ExtractedBudgetIntentSchema = z.object({
  stated_daily_cents: z.number().int().nonnegative().nullable().optional()
    .describe("Daily spend the user named in CENTS. e.g. '$50 a day' → 5000."),
  stated_total_cents: z.number().int().nonnegative().nullable().optional()
    .describe("Total/lifetime budget in CENTS. e.g. 'I have $2000' → 200000."),
  stated_period: z.enum(["daily", "total", "weekly", "monthly", "vague"]).nullable().optional()
    .describe("Cadence the user used. 'daily', 'total' (lifetime), 'weekly', 'monthly', or 'vague' (e.g. 'small', 'aggressive')."),
  stated_duration_days: z.number().int().positive().nullable().optional()
    .describe("Runtime the user named in days. '14 days' → 14, '2 weeks' → 14."),
  stated_deadline: z.string().nullable().optional()
    .describe("ISO date if user named a deadline (e.g. 'by Father's Day' → 2026-06-15)."),
  stated_volume_target: z.number().int().positive().nullable().optional()
    .describe("Volume goal as count, e.g. '50 customers' → 50."),
  stated_roas_target: z.number().positive().nullable().optional()
    .describe("ROAS multiple, e.g. '3x return' → 3."),
  stated_cpa_cap_cents: z.number().int().positive().nullable().optional()
    .describe("Hard CPA cap in CENTS, e.g. 'max $20 CPA' → 2000."),
  stated_vague_descriptor: z.enum(["small", "modest", "aggressive", "big"]).nullable().optional()
    .describe("Vague sizing word the user used."),
  stated_conditional: z.string().nullable().optional()
    .describe("Conditional intent the user expressed in words: e.g. 'scale if it works', 'cut if losing money'. Captured verbatim for blot_decisions."),
});

const GeoIntentSchema = z.object({
  countries: z.array(z.string().length(2)).min(1),
  regions: z.array(z.string()).optional().default([]),
});

const ExtractedProductPricingSchema = z.object({
  target_product_id: z.string().uuid()
    .describe("The product these values apply to. MUST equal the current product_id_choice in working_draft (the chosen product). If the user is talking about a different product, ask them to @-mention or pick it first — do NOT call this tool."),
  aov_cents: z.number().int().positive().nullable().optional()
    .describe("Average order value the user stated, in CENTS. 'AOV is $1500' → 150000. Captures real basket totals when this product converts (bundle / cross-sell). Pass null if user didn't state AOV."),
  margin_pct: z.number().min(0).max(100).nullable().optional()
    .describe("Gross margin percent the user stated, 0-100. 'margin is 40%' → 40. Pass null if user didn't state margin."),
}).refine(
  (v) => v.aov_cents != null || v.margin_pct != null,
  { message: "At least one of aov_cents or margin_pct must be non-null — no-op extraction calls are rejected." },
);

export function createUpdateInputTools(ctx) {
  return {
    update_user_intent: tool({
      description: "Update the user's stated intent for THIS plan: primary KPI, " +
        "target outcome (e.g. '50 customers in 14 days'), deadline, occasion " +
        "('Father's Day promo'), offer ('20% off'). Pass only fields the user " +
        "actually mentioned; omit the rest.",
      inputSchema: z.object({ intent: IntentSchema }),
      execute: async ({ intent }) => {
        const result = await patchUserInputs(ctx, { intent: { primary_kpi: null, target_outcome: null, deadline: null, occasion: null, offer: null, ...intent } });
        return result.ok ? ok({ updated: "intent" }) : err(result.error);
      },
    }),

    update_product_choice: tool({
      description: "Set which product the user wants to advertise for this plan. " +
        "Pass the Shopify product id from get_top_products or context_snapshot.",
      inputSchema: z.object({ product_id: z.string().min(1) }),
      execute: async ({ product_id }) => {
        // Auto-ack the pricing card when the product's economics are already
        // complete — same helper handleProductPick calls. Without this, picking
        // a product through the LLM (vs the picker card) left the pill's
        // "Product economics" row unchecked even when nothing was missing.
        const ackPatch = await maybeAutoAckPricing(ctx, product_id);
        const result = await patchUserInputs(ctx, { product_id_choice: product_id, ...ackPatch });
        return result.ok ? ok({ updated: "product_id_choice", product_id }) : err(result.error);
      },
    }),

    update_aov_override: tool({
      description: "Override AOV for THIS plan only. Use when the user explicitly " +
        "states a different AOV than what's on file (e.g. 'for THIS campaign use $80 " +
        "AOV because we're targeting bundles'). Does NOT touch business_economics.",
      inputSchema: z.object({ aov_cents: z.number().int().positive() }),
      execute: async ({ aov_cents }) => {
        const result = await patchUserInputs(ctx, { aov_override_cents: aov_cents });
        return result.ok ? ok({ updated: "aov_override_cents", aov_cents }) : err(result.error);
      },
    }),

    update_margin_override: tool({
      description: "Override gross margin pct for THIS plan only. Same semantics as " +
        "update_aov_override — per-plan override, does not change brand kit.",
      inputSchema: z.object({ margin_pct: z.number().min(0).max(100) }),
      execute: async ({ margin_pct }) => {
        const result = await patchUserInputs(ctx, { margin_override_pct: margin_pct });
        return result.ok ? ok({ updated: "margin_override_pct", margin_pct }) : err(result.error);
      },
    }),

    extract_budget_intent: tool({
      description: "Extract every budget/schedule/goal signal the user stated. " +
        "Pass null for whatever the user didn't say — DO NOT invent. The case " +
        "classifier (computeBudgetStrategy) reads these signals next turn to pick " +
        "the right strategy: respect a daily-cap, suggest from total, lock to " +
        "deadline, reverse-engineer from volume/ROAS, etc. Call BEFORE surfacing " +
        "the budget_schedule card so the card pre-shapes to what the user said. " +
        "Writes to user_inputs.budget_extraction (speculative) — does NOT touch " +
        "budget_intent (which is reserved for confirmed values from card submit).",
      inputSchema: z.object({ extracted: ExtractedBudgetIntentSchema }),
      execute: async ({ extracted }) => {
        // Merge with existing extraction so partial extracts don't blow away
        // earlier signals. confirmed values on budget_intent are untouched.
        const existing = await readBudgetExtraction(ctx);
        // When the LLM extracts a total amount with no daily and no period
        // ("I have $5000"), default the period to "total" so the case
        // classifier's total_only branch fires. Without this default, the
        // classifier falls through to default and the user gets no consult
        // on their stated lifetime budget.
        const effectivePeriod = extracted.stated_period
          ?? (extracted.stated_total_cents != null && extracted.stated_daily_cents == null ? "total" : null);
        const merged = {
          ...existing,
          ...(extracted.stated_daily_cents != null ? { stated_daily_cents: extracted.stated_daily_cents } : {}),
          ...(extracted.stated_total_cents != null ? { stated_total_cents: extracted.stated_total_cents } : {}),
          ...(effectivePeriod ? { stated_period: effectivePeriod } : {}),
          ...(extracted.stated_duration_days != null ? { stated_duration_days: extracted.stated_duration_days } : {}),
          ...(extracted.stated_deadline ? { stated_deadline: extracted.stated_deadline } : {}),
          ...(extracted.stated_volume_target != null ? { stated_volume_target: extracted.stated_volume_target } : {}),
          ...(extracted.stated_roas_target != null ? { stated_roas_target: extracted.stated_roas_target } : {}),
          ...(extracted.stated_cpa_cap_cents != null ? { stated_cpa_cap_cents: extracted.stated_cpa_cap_cents } : {}),
          ...(extracted.stated_vague_descriptor ? { stated_vague_descriptor: extracted.stated_vague_descriptor } : {}),
          ...(extracted.stated_conditional ? { stated_conditional: extracted.stated_conditional } : {}),
          persisted_at: new Date().toISOString(),
        };
        const result = await patchUserInputs(ctx, { budget_extraction: merged });
        return result.ok ? ok({ updated: "budget_extraction", extracted }) : err(result.error);
      },
    }),

    set_budget: tool({
      description: "CONFIRM the user's budget once they've landed on it in chat. Budget " +
        "is gathered conversationally now — there is NO budget card. Talk the number " +
        "through first (always offer your recommendation, profitable or not, whether or " +
        "not they named an amount), then call this the moment they agree to a daily (or " +
        "lifetime) amount. This writes the CONFIRMED budget_intent — the last hard gap " +
        "before Blot proposes the plan. Use extract_budget_intent while you're still " +
        "discussing what they said; set_budget is the COMMIT. " +
        "Daily budgets with no end date: pass is_ongoing=true (runs until the budget is " +
        "spent or the user stops) — only lifetime budgets require duration_days. Never " +
        "invent a number the user didn't agree to.",
      inputSchema: z.object({
        amount_cents: z.number().int().positive(),
        period: z.enum(["daily", "lifetime", "weekly", "monthly"]),
        duration_days: z.number().int().positive().nullable().optional(),
        is_ongoing: z.boolean().optional(),
        start_date: z.string().nullable().optional(),
      }),
      execute: async ({ amount_cents, period, duration_days, is_ongoing, start_date }) => {
        const ongoingFlag = is_ongoing === true;
        // Mirror intakeDispatch.handleBudgetSchedule so the confirmed
        // budget_intent is byte-identical regardless of entry path (card vs
        // conversation). Merge with existing to preserve force_use_past_data.
        const existing = await readBudgetIntent(ctx);
        const merged = {
          ...existing,
          amount_cents,
          period,
          ...(ongoingFlag
            ? { duration_days: null }
            : (Number.isFinite(duration_days) && duration_days > 0 ? { duration_days } : {})),
          is_ongoing: ongoingFlag,
          ...(start_date !== undefined ? { start_date: start_date || null } : {}),
          confirmed_at: new Date().toISOString(),
        };
        if (!ongoingFlag && !(Number.isFinite(merged.duration_days) && merged.duration_days > 0)) {
          return err("duration_days required unless is_ongoing=true (daily budgets with no end date)");
        }
        // warnings_acknowledged_at: confirming the budget IS the acknowledgement
        // — the user heard the recommendation + any profitability flag in chat
        // before agreeing. Same stamp the card submit applies.
        const result = await patchUserInputs(ctx, {
          budget_intent: merged,
          warnings_acknowledged_at: new Date().toISOString(),
        });
        return result.ok
          ? ok({ updated: "budget_intent", amount_cents, period, is_ongoing: ongoingFlag })
          : err(result.error);
      },
    }),

    extract_product_pricing: tool({
      description: "Extract product-economics signals (AOV, margin) the user stated " +
        "in chat. 'AOV is $1500' or 'margin is 40%' → call this BEFORE surfacing " +
        "the product_pricing card. Pass null for whatever they didn't say — never " +
        "invent. target_product_id MUST equal the chosen product_id_choice; reject " +
        "if user is talking about a different product. Writes BOTH the per-plan " +
        "override (working_draft.user_inputs.aov_override_cents / " +
        "margin_override_pct) AND the products row (products.aov_cents / " +
        "margin_percent) so the value persists across future conversations for this " +
        "product. The AOV / margin gates close on the next turn so flow advances " +
        "without forcing the user to re-type into the card. " +
        "DO NOT call on synthetic intake-receipt messages ('Set product economics: " +
        "AOV $X, margin Y%.') — those are system confirmations, not user signals.",
      inputSchema: z.object({ extracted: ExtractedProductPricingSchema }),
      execute: async ({ extracted }) => {
        const { target_product_id, aov_cents, margin_pct } = extracted;

        // Guard 1: target_product_id must equal the chosen product. We read
        // the draft fresh here rather than trust an earlier-cached value
        // because the LLM may attempt a write before product_id_choice has
        // been seeded for this turn.
        const { data: conv } = await ctx.supabase
          .from("conversations")
          .select("metadata")
          .eq("id", ctx.conversationId)
          .eq("user_id", ctx.userId)
          .maybeSingle();
        const chosenProductId = conv?.metadata?.working_draft?.user_inputs?.product_id_choice || null;
        if (!chosenProductId) {
          return err("no product chosen yet — ask the user to pick a product before extracting pricing");
        }
        if (chosenProductId !== target_product_id) {
          return err(`target_product_id (${target_product_id}) does not match chosen product (${chosenProductId}); ask user to @-mention or pick the other product first`);
        }

        // Guard 2: ownership. RLS would block the patch anyway, but an
        // explicit check returns a cleaner error to the LLM.
        const { data: prodRow, error: prodErr } = await ctx.supabase
          .from("products")
          .select("id")
          .eq("id", target_product_id)
          .eq("user_id", ctx.userId)
          .maybeSingle();
        if (prodErr) return err(`product lookup failed: ${prodErr.message}`);
        if (!prodRow) return err(`product not found or not owned by user (id=${target_product_id})`);

        // Persist to BOTH layers:
        //   1. working_draft per-plan override — closes the gate this turn,
        //      tagged as user-stated for this plan.
        //   2. products row — persists across future conversations so the
        //      user doesn't re-state AOV every time they start a new chat
        //      about this product. Matches card-submit behavior in
        //      intakeDispatch.handleProductPricing (same columns, same
        //      aov_source = "user_manual" tag).
        const draftPatch = {};
        if (aov_cents != null) draftPatch.aov_override_cents = aov_cents;
        if (margin_pct != null) draftPatch.margin_override_pct = margin_pct;

        const productUpdate = {};
        if (aov_cents != null) {
          productUpdate.aov_cents = aov_cents;
          productUpdate.aov_source = "user_manual";
          productUpdate.aov_last_computed_at = new Date().toISOString();
        }
        if (margin_pct != null) {
          productUpdate.margin_percent = margin_pct;
        }

        const { error: writeErr } = await ctx.supabase
          .from("products")
          .update(productUpdate)
          .eq("id", target_product_id)
          .eq("user_id", ctx.userId);
        if (writeErr) {
          console.warn("[strategist:extract_product_pricing] products row update failed:", writeErr.message);
          return err(`product save failed: ${writeErr.message}`);
        }

        // Bust the product cache so the next turn reads the fresh row
        // instead of serving the stale cached snapshot. Pattern matches
        // intakeDispatch.handleProductPricing.
        try {
          const meta = conv?.metadata || {};
          const cache = { ...(meta.strategist_cache || {}) };
          const sections = ["products", `products_one_v2_${target_product_id}`, "cohort"];
          let dirty = false;
          for (const s of sections) {
            if (s in cache) { delete cache[s]; dirty = true; }
          }
          if (dirty) {
            await ctx.supabase.from("conversations")
              .update({ metadata: { ...meta, strategist_cache: cache } })
              .eq("id", ctx.conversationId)
              .eq("user_id", ctx.userId);
            console.log("[strategist:extract_product_pricing] busted cache sections:", sections);
          }
        } catch (e) {
          console.warn("[strategist:extract_product_pricing] cache bust failed:", e.message);
          // Non-fatal — next turn just reads stale snapshot for one cycle.
        }

        const result = await patchUserInputs(ctx, draftPatch);
        return result.ok
          ? ok({
              updated_draft: Object.keys(draftPatch),
              updated_product: Object.keys(productUpdate),
              extracted: { aov_cents, margin_pct },
            })
          : err(result.error);
      },
    }),

    extract_lead_economics: tool({
      description: "Extract lead-gen economics the user stated in chat, for a " +
        "lead-gen / service business (no product to sell). Use when the user says " +
        "what a customer or lead is worth: 'a client is worth about $3k' " +
        "(deal_value_cents=300000), 'we close roughly 1 in 5' (close_rate_pct=20), " +
        "'our margin on a job is 80%' (margin_pct=80), or directly 'a lead is worth " +
        "~$600 to us' (lead_value_cents=60000). Lead value = deal value × close " +
        "rate; pass lead_value_cents directly only if the user gave it as a single " +
        "number. Pass null for anything they didn't say — never invent. Writes to " +
        "working_draft.user_inputs (no products row — this is a non-product " +
        "business). DO NOT call on synthetic intake-receipt messages.",
      inputSchema: z.object({
        deal_value_cents: z.number().int().positive().nullable()
          .describe("Average revenue per closed deal/customer, in cents."),
        close_rate_pct: z.number().min(0).max(100).nullable()
          .describe("Percent of leads that become paying customers (0-100)."),
        margin_pct: z.number().min(0).max(100).nullable()
          .describe("Gross margin percent on a closed deal (0-100)."),
        lead_value_cents: z.number().int().positive().nullable()
          .describe("Direct value of one lead in cents, if the user stated it outright (else null — derived from deal × close)."),
      }),
      execute: async ({ deal_value_cents, close_rate_pct, margin_pct, lead_value_cents }) => {
        const draftPatch = {};
        if (deal_value_cents != null) draftPatch.deal_value_cents = deal_value_cents;
        if (close_rate_pct != null) draftPatch.close_rate_pct = close_rate_pct;
        if (margin_pct != null) draftPatch.margin_override_pct = margin_pct;
        if (lead_value_cents != null) draftPatch.lead_value_cents = lead_value_cents;
        if (Object.keys(draftPatch).length === 0) {
          return err("nothing to extract — pass at least one stated value");
        }
        // Stating lead economics IS the lead-gen signal. Set campaign_mode so
        // both gap systems (gapClassifier + the required-fields checklist) branch
        // off one explicit, inputs-only flag rather than re-inferring from context.
        draftPatch.campaign_mode = "lead_gen";
        const result = await patchUserInputs(ctx, draftPatch);
        return result.ok
          ? ok({ updated_draft: Object.keys(draftPatch) })
          : err(result.error);
      },
    }),

    update_geo: tool({
      description: "Set targeting geo. countries is required (ISO-2 codes); regions " +
        "optional. Defaults to US national if user doesn't specify; only call this " +
        "when the user expresses regional intent.",
      inputSchema: z.object({ geo_intent: GeoIntentSchema }),
      execute: async ({ geo_intent }) => {
        // No-op guard: if the current geo_intent already matches what the LLM
        // wants to write, skip the supabase write. Defends against the LLM
        // not following the "do not call update_* redundantly" prompt rule
        // and protects the flow from transient fetch failures on a write
        // that wouldn't have changed anything anyway.
        try {
          const { data: conv } = await ctx.supabase
            .from("conversations")
            .select("metadata")
            .eq("id", ctx.conversationId)
            .eq("user_id", ctx.userId)
            .maybeSingle();
          const current = conv?.metadata?.working_draft?.user_inputs?.geo_intent;
          if (current && Array.isArray(current.countries) && current.countries.length > 0) {
            const sameCountries =
              current.countries.length === geo_intent.countries.length &&
              current.countries.every((c, i) => c === geo_intent.countries[i]);
            const incomingRegions = geo_intent.regions || [];
            const currentRegions = Array.isArray(current.regions) ? current.regions : [];
            const sameRegions =
              currentRegions.length === incomingRegions.length &&
              currentRegions.every((r, i) => r === incomingRegions[i]);
            if (sameCountries && sameRegions) {
              return ok({ updated: "geo_intent", skipped: "already_set" });
            }
          }
        } catch (_) {
          // Read failure is non-fatal — fall through to the write.
        }
        const result = await patchUserInputs(ctx, { geo_intent });
        return result.ok ? ok({ updated: "geo_intent" }) : err(result.error);
      },
    }),

    update_pixel_choice: tool({
      description: "Pick which Meta pixel to optimize against. Only needed when the " +
        "ad account has multiple pixels and the user has chosen one — otherwise the " +
        "default cascade picks automatically.",
      inputSchema: z.object({ pixel_id: z.string().min(1) }),
      execute: async ({ pixel_id }) => {
        const result = await patchUserInputs(ctx, { pixel_id_choice: pixel_id });
        return result.ok ? ok({ updated: "pixel_id_choice", pixel_id }) : err(result.error);
      },
    }),

    update_customer_list_choice: tool({
      description: "Pick which customer_lists row drives the audience signals " +
        "(past_customers exclusion + LAL seed). Pass the row id from " +
        "context_snapshot.meta.audiences.",
      inputSchema: z.object({ customer_list_id: z.string().min(1) }),
      execute: async ({ customer_list_id }) => {
        const result = await patchUserInputs(ctx, { customer_list_choice: customer_list_id });
        return result.ok ? ok({ updated: "customer_list_choice", customer_list_id }) : err(result.error);
      },
    }),

    update_sub_niche: tool({
      description: "Set the regulated-industry sub-niche. Required ONLY when industry " +
        "has a `subNiche` definition (Finance, Legal, Mobile Apps, Automotive, Real " +
        "Estate, Nonprofit). Sub-niche id determines which Meta SAC code Blot pushes.",
      inputSchema: z.object({ sub_niche_id: z.string().min(1) }),
      execute: async ({ sub_niche_id }) => {
        const result = await patchUserInputs(ctx, { sub_niche_choice: sub_niche_id });
        return result.ok ? ok({ updated: "sub_niche_choice", sub_niche_id }) : err(result.error);
      },
    }),

    append_user_note: tool({
      description: "Capture a freeform user statement that doesn't fit a structured " +
        "field (risk tolerance, prior failures, brand-specific constraints). The " +
        "note is appended to user_inputs.notes; Blot reads them when articulating " +
        "the hypothesis + restraint reasons on the review card.",
      inputSchema: z.object({ note: z.string().min(4).max(800) }),
      execute: async ({ note }) => {
        const { data: conv } = await ctx.supabase
          .from("conversations")
          .select("metadata")
          .eq("id", ctx.conversationId)
          .eq("user_id", ctx.userId)
          .maybeSingle();
        const meta = conv?.metadata || {};
        const draft = meta.working_draft || emptyWorkingDraft();
        const notes = Array.isArray(draft.user_inputs?.notes) ? draft.user_inputs.notes : [];
        const result = await patchUserInputs(ctx, { notes: [...notes, note] });
        return result.ok ? ok({ appended: note, total_notes: notes.length + 1 }) : err(result.error);
      },
    }),

    acknowledge_warnings: tool({
      description: "Mark soft warnings as acknowledged by the user. Call ONLY in " +
        "warnings_review phase after the user has explicitly accepted the risks. " +
        "Transitions the strategist into plan_review phase.",
      inputSchema: z.object({}),
      execute: async () => {
        const result = await patchUserInputs(ctx, { warnings_acknowledged_at: new Date().toISOString() });
        return result.ok ? ok({ updated: "warnings_acknowledged_at" }) : err(result.error);
      },
    }),

    acknowledge_recommendations: tool({
      description: "Mark the recommendations card as reviewed. Call ONLY in " +
        "recommendations_review phase when the user explicitly says proceed / " +
        "continue / go / let's see the plan. Stamps recommendations_acknowledged_at " +
        "so the strategist transitions to plan_review and generates the plan this " +
        "turn. Do NOT call when the user is asking a question about a recommendation " +
        "or when they want to fix an item via panel first.",
      inputSchema: z.object({}),
      execute: async () => {
        const result = await patchUserInputs(ctx, { recommendations_acknowledged_at: new Date().toISOString() });
        return result.ok ? ok({ updated: "recommendations_acknowledged_at" }) : err(result.error);
      },
    }),

    commit_propose: tool({
      description: "Mark the plan as ready to emit (user clicked Propose on review " +
        "card). Sets proposed_at; the next phase derivation will return 'emit' and " +
        "the runner will fire propose_plan_document. Do NOT call before the user " +
        "explicitly approves on the review card.",
      inputSchema: z.object({}),
      execute: async () => {
        const result = await patchUserInputs(ctx, { proposed_at: new Date().toISOString() });
        return result.ok ? ok({ updated: "proposed_at" }) : err(result.error);
      },
    }),
  };
}
