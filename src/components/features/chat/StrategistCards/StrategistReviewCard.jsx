"use client";

/**
 * Path C plan_review card — surfaces working_draft + blot_decisions for
 * last-minute review before the strategist commits propose_plan_document.
 *
 * No inline edit buttons. The user refines via chat ("change budget to $80")
 * → strategist update_* tools fire → re-render of this card on the next turn.
 *
 * Single action: "Propose plan" button sends a synthetic chat message the
 * strategist's intent classifier picks up as plan_action → commit_propose →
 * phase transitions to emit → propose_plan_document writes the row.
 *
 * Inputs:
 *   - workingDraft: full 3-layer draft from conversation.metadata.working_draft
 *   - contextSnapshot: brand_kit + shopify + meta from the same load (for product display)
 *   - onPropose(): callback to send the synthetic chat message
 *   - disabled: true while a stream is in-flight
 */

import { ShoppingBagIcon } from "@heroicons/react/24/outline";

const ARCHETYPE_LABELS = {
  BROAD_ACQUISITION: "Advantage+ Sales (broad acquisition)",
  BROAD_PLUS_RETENTION: "Advantage+ Sales (prospecting + retention)",
  COLD_LAUNCH: "Cold launch (no audience signals)",
};

const dollars = (cents) => cents == null ? "—" : `$${(cents / 100).toFixed(2)}`;
const pct = (p) => p == null ? "—" : `${p}%`;

export default function StrategistReviewCard({ workingDraft, contextSnapshot, onPropose, disabled }) {
  if (!workingDraft) return null;
  const ui = workingDraft.user_inputs || {};
  const bd = workingDraft.blot_decisions || {};
  const cs = contextSnapshot || {};

  const product = cs.business?.products?.find((p) => p.id === ui.product_id_choice);
  // Per-product cascade — same as the strategist's resolver, kept in sync so
  // what the review card displays exactly matches what the break-even math
  // used. Account-level business AOV/margin are NOT read here (and aren't
  // sent in the review_card_data payload anymore). The chosen product's
  // economics are the only honest answer for a single-product campaign.
  let aov = null, aovSrc = "not set";
  if (ui.aov_override_cents != null) {
    aov = ui.aov_override_cents;
    aovSrc = "from your override";
  } else if (product?.aov_cents != null && product.aov_cents > 0) {
    aov = product.aov_cents;
    aovSrc = product.aov_source === "shopify_basket"
      ? "from your Shopify baskets"
      : product.aov_source === "user_manual"
        ? "you set on the pricing card"
        : "from this product";
  } else if (product?.price_cents != null && product.price_cents > 0) {
    aov = product.price_cents;
    aovSrc = "using product price as conservative AOV floor";
  }

  let margin = null, marginSrc = "not set";
  if (ui.margin_override_pct != null) {
    margin = ui.margin_override_pct;
    marginSrc = "from your override";
  } else if (product?.margin_pct != null && product.margin_pct > 0) {
    margin = product.margin_pct;
    marginSrc = "from this product";
  }
  const budget = ui.budget_intent;
  const archetype = ARCHETYPE_LABELS[bd.archetype] || bd.archetype || "—";

  return (
    <div className="mt-3 rounded-xl border border-plum/25 bg-plum/5 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-plum/15">
        <div>
          <p className="text-[14px] font-semibold text-ink">Plan ready for review</p>
          <p className="text-[12px] text-ink/60 mt-0.5">Refine anything by chatting. Click Propose to commit.</p>
        </div>
      </div>

      <div className="px-3 py-2 flex flex-col gap-1.5">
        <SectionLabel>Strategy</SectionLabel>
        <ReviewRow label="Archetype" value={archetype} note={bd.archetype_reasoning} />
        <ReviewRow label="Target CPA" value={dollars(bd.target_cpa_cents)} note={bd.target_cpa_source ? `derived ${bd.target_cpa_source}` : null} />
        <ReviewRow label="Optimization" value={bd.optimization_event || "—"} />
        <ReviewRow label="Ad sets" value={bd.ad_set_count ? `${bd.ad_set_count}` : "—"} note={bd.ads_per_ad_set ? `~${bd.ads_per_ad_set.prospecting || ""} ads/set` : null} />

        <SectionLabel className="mt-3">Inputs</SectionLabel>
        <ReviewRow label="Product" value={
          product ? (
            <ProductValue name={product.name} imageUrl={product.image_url} />
          ) : ui.product_id_choice ? `id ${ui.product_id_choice}` : "—"
        } />
        <ReviewRow label="AOV" value={dollars(aov)} note={aovSrc} />
        <ReviewRow label="Margin" value={pct(margin)} note={marginSrc} />
        <ReviewRow label="Budget" value={budget?.amount_cents ? `${dollars(budget.amount_cents)} / ${budget.period}` : "—"} note={budget?.duration_days ? `${budget.duration_days} days${budget.start_date ? ` from ${budget.start_date}` : ""}` : null} />
        <ReviewRow label="Geo" value={ui.geo_intent?.countries?.join(", ") || "US (default)"} note={ui.geo_intent?.regions?.length ? ui.geo_intent.regions.join(", ") : null} />
        <ReviewRow label="Pixel" value={ui.pixel_id_choice || cs.meta?.pixel_id || "—"} />
        <ReviewRow label="Customer list" value={
          ui.customer_list_choice
            ? cs.meta?.audiences?.find((a) => a.id === ui.customer_list_choice)?.name || ui.customer_list_choice
            : cs.meta?.audiences?.[0]?.name || "(none)"
        } />
        {ui.sub_niche_choice && (
          <ReviewRow label="Sub-niche" value={ui.sub_niche_choice} note="regulated industry" />
        )}

        {ui.notes?.length > 0 && (
          <>
            <SectionLabel className="mt-3">Your notes</SectionLabel>
            <ul className="px-3 py-1 list-disc list-inside text-[12.5px] text-ink/75 space-y-0.5">
              {ui.notes.slice(-3).map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </>
        )}
      </div>

      <div className="px-4 py-3 border-t border-plum/15 flex items-center justify-between gap-3">
        <p className="text-[11px] text-ink/55">
          Want changes? Tell me in chat — &ldquo;change budget to $80&rdquo; — and I&rsquo;ll re-run the projection.
        </p>
        <button
          type="button"
          onClick={onPropose}
          disabled={disabled}
          className="px-4 py-2 rounded-lg bg-plum text-white text-[13px] font-medium hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Propose plan
        </button>
      </div>
    </div>
  );
}

function SectionLabel({ children, className = "" }) {
  return <p className={`px-3 text-[10px] font-semibold uppercase tracking-wide text-plum/70 ${className}`}>{children}</p>;
}

function ReviewRow({ label, value, note }) {
  return (
    <div className="flex items-start gap-3 px-3 py-1.5 rounded-md hover:bg-plum/[0.04] transition-colors">
      <span className="text-[12px] text-ink/55 w-24 shrink-0 pt-0.5">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <span className="text-[13px] text-ink">{value}</span>
        {note && <span className="text-[11px] text-ink/45 italic">{note}</span>}
      </div>
    </div>
  );
}

function ProductValue({ name, imageUrl }) {
  return (
    <span className="flex items-center gap-2">
      {imageUrl ? (
        <img src={imageUrl} alt={name} className="w-6 h-6 rounded object-cover border border-plum/15" />
      ) : (
        <span className="w-6 h-6 rounded bg-plum/10 flex items-center justify-center border border-plum/15">
          <ShoppingBagIcon className="w-3.5 h-3.5 text-plum/50" />
        </span>
      )}
      <span className="text-[13px] text-ink">{name}</span>
    </span>
  );
}
