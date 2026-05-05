"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { mutate as swrMutate } from "swr";
import {
  ExclamationTriangleIcon,
  CheckCircleIcon,
  LinkIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";
import { useBrandKit } from "@/hooks";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Brand-level AOV + margin step. Sits after the budget step.
 *
 * AOV cascade (already resolved server-side at Shopify sync time):
 *   business_economics.aov_cents_override → shopify_meta AOV → shopify_all AOV
 *   No industry fallback — empty until the user types or Shopify syncs.
 *
 * Margin: profit_margin_percent on business_economics. No Shopify auto-derive
 * (orders don't carry COGS). Manual entry is the only path.
 *
 * Save-as-default: any manual edit lets the user persist back to
 * business_economics via /api/brand-kit. Skipping the save scopes the value
 * to this campaign only via answers.brand_economics.
 *
 * Shopify-not-connected fallback: probe the user's website URL via
 * /api/shopify/detect. If it's a Shopify store, surface a Connect Shopify
 * prompt that opens the settings panel; live-refresh on `shopify-hydrated`.
 */
export default function IntakeBrandEconomicsCard({
  previousData,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
}) {
  const { business: brandKit, refetch: refetchBrandKit } = useBrandKit();
  const { integrations } = useIntegrations();
  const { openPanel } = useWorkspace();

  const shopifyConnected = !!integrations?.find(
    (i) => i.platform === "shopify" && i.is_active,
  );

  const savedAovCents = brandKit?.aov_cents_override ?? brandKit?.aov_cents_computed ?? brandKit?.aov_cents ?? null;
  const savedAovSource = brandKit?.aov_source || null;
  const savedMargin = brandKit?.profit_margin_percent ?? null;
  const savedMarginSource = brandKit?.margin_source || null;
  const websiteUrl = brandKit?.source_url || null;

  // Seed inputs: previous answer takes precedence (user re-entered the step
  // after editing from confirm), then saved brand-kit value.
  const [aovDollars, setAovDollars] = useState(() => {
    const cents = previousData?.aov_cents ?? savedAovCents;
    return cents != null ? (cents / 100).toFixed(2) : "";
  });
  const [margin, setMargin] = useState(() => {
    const m = previousData?.margin_percent ?? savedMargin;
    return m != null ? String(m) : "";
  });
  const [aovSource, setAovSource] = useState(previousData?.aov_source || savedAovSource);
  const [marginSource, setMarginSource] = useState(previousData?.margin_source || savedMarginSource);
  const [savingDefault, setSavingDefault] = useState(false);
  const [defaultSaveError, setDefaultSaveError] = useState(null);
  const [defaultSaved, setDefaultSaved] = useState(false);

  // Track the original prefill — used to (a) detect manual edits and (b)
  // decide whether to show "Save as default."
  const [originalAovDollars, setOriginalAovDollars] = useState(aovDollars);
  const [originalMargin, setOriginalMargin] = useState(margin);

  // Re-seed if brand-kit refetches (e.g. user just connected Shopify and
  // hydration landed) and the user hasn't typed anything.
  useEffect(() => {
    if (previousData) return;
    if (savedAovCents != null && (aovDollars === "" || aovDollars === originalAovDollars)) {
      const fresh = (savedAovCents / 100).toFixed(2);
      if (fresh !== aovDollars) {
        setAovDollars(fresh);
        setOriginalAovDollars(fresh);
        setAovSource(savedAovSource);
      }
    }
    if (savedMargin != null && (margin === "" || margin === originalMargin)) {
      const fresh = String(savedMargin);
      if (fresh !== margin) {
        setMargin(fresh);
        setOriginalMargin(fresh);
        setMarginSource(savedMarginSource);
      }
    }
  }, [savedAovCents, savedMargin, savedAovSource, savedMarginSource]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live-refresh after Shopify hydration completes — pulls the freshly-synced
  // AOV into business_economics, then SWR mutate fires this hook to re-seed.
  useEffect(() => {
    const onHydrated = async () => {
      await refetchBrandKit();
    };
    window.addEventListener("shopify-hydrated", onHydrated);
    window.addEventListener("shopify-connected", onHydrated);
    return () => {
      window.removeEventListener("shopify-hydrated", onHydrated);
      window.removeEventListener("shopify-connected", onHydrated);
    };
  }, [refetchBrandKit]);

  // Probe website URL for Shopify only when no integration AND we have a URL.
  // Cheap fail-closed: if probe errors, we just don't show the prompt.
  const [shopifyDetected, setShopifyDetected] = useState(false);
  useEffect(() => {
    if (shopifyConnected || !websiteUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/shopify/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: websiteUrl }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.isShopify) setShopifyDetected(true);
      } catch { /* fail closed */ }
    })();
    return () => { cancelled = true; };
  }, [shopifyConnected, websiteUrl]);

  // Manual edits flip the source to "manual" and surface the save-as-default
  // affordance. Comparing against the original prefill (not the live brand-kit
  // value) means re-typing the exact same number doesn't trigger the prompt.
  const aovEdited = aovDollars !== originalAovDollars;
  const marginEdited = margin !== originalMargin;
  const eitherEdited = aovEdited || marginEdited;

  const handleAovChange = (raw) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const val = parts.length > 2
      ? parts[0] + "." + parts.slice(1).join("")
      : parts[1]?.length > 2
        ? parts[0] + "." + parts[1].slice(0, 2)
        : cleaned;
    setAovDollars(val);
    if (val !== originalAovDollars) setAovSource("manual");
    setDefaultSaved(false);
  };

  const handleMarginChange = (raw) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const val = parts.length > 2 ? parts[0] + "." + parts.slice(1).join("") : cleaned;
    const num = val === "" ? "" : Math.min(parseFloat(val) || 0, 100);
    setMargin(val === "" ? "" : String(num));
    if (val !== originalMargin) setMarginSource("manual");
    setDefaultSaved(false);
  };

  const aovCents = useMemo(() => {
    const num = parseFloat(aovDollars);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  }, [aovDollars]);

  const marginNum = useMemo(() => {
    const num = parseFloat(margin);
    return Number.isFinite(num) && num > 0 && num <= 100 ? num : null;
  }, [margin]);

  const isValid = aovCents != null && marginNum != null;

  const handleSaveAsDefault = useCallback(async () => {
    if (!isValid) return;
    setSavingDefault(true);
    setDefaultSaveError(null);
    try {
      const payload = { business: {} };
      if (aovEdited) payload.business.aov_cents_override = aovCents;
      if (marginEdited) payload.business.profit_margin_percent = marginNum;
      const res = await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("save_failed");
      await swrMutate("brand-kit");
      setOriginalAovDollars(aovDollars);
      setOriginalMargin(margin);
      setDefaultSaved(true);
    } catch {
      setDefaultSaveError("Couldn't save. Try again.");
    } finally {
      setSavingDefault(false);
    }
  }, [isValid, aovEdited, marginEdited, aovCents, marginNum, aovDollars, margin]);

  const handleContinue = useCallback(() => {
    if (!isValid) return;
    onSelect?.({
      label: `$${(aovCents / 100).toFixed(2)} AOV · ${marginNum}% margin`,
      aov_cents: aovCents,
      margin_percent: marginNum,
      aov_source: aovSource,
      margin_source: marginSource,
      saved_as_default: defaultSaved || (!aovEdited && !marginEdited),
    });
  }, [isValid, aovCents, marginNum, aovSource, marginSource, defaultSaved, aovEdited, marginEdited, onSelect]);

  return (
    <div className="flex flex-col gap-4">
      {/* Shopify connect prompt — only when no integration AND site looks like Shopify */}
      {!shopifyConnected && shopifyDetected && (
        <div className="px-1">
          <p className="text-[12px] text-ink/60 leading-snug">
            Looks like your site is on Shopify. Connect it and Blot will pull your real average order value automatically.
          </p>
          <button
            type="button"
            onClick={() => openPanel("settings", { tab: "integrations" })}
            className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] text-plum/80 hover:text-plum transition-colors"
          >
            <LinkIcon className="w-3.5 h-3.5" />
            Connect Shopify
          </button>
        </div>
      )}

      {/* Inputs */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-[12px] text-slate/60">Average order value</label>
          <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
            <span className="text-[13px] text-slate/40 pl-2.5 select-none">$</span>
            <input
              type="text"
              inputMode="decimal"
              value={aovDollars}
              onChange={(e) => handleAovChange(e.target.value)}
              placeholder="50.00"
              disabled={disabled}
              className="w-full text-[13px] text-ink bg-transparent px-1.5 py-1.5 outline-none tabular-nums"
            />
          </div>
          <SourceLabel source={aovSource} edited={aovEdited} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[12px] text-slate/60">Profit margin</label>
          <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
            <input
              type="text"
              inputMode="decimal"
              value={margin}
              onChange={(e) => handleMarginChange(e.target.value)}
              placeholder="40"
              disabled={disabled}
              className="w-full text-[13px] text-ink bg-transparent pl-2.5 pr-1.5 py-1.5 outline-none tabular-nums"
            />
            <span className="text-[13px] text-slate/40 pr-2.5 select-none">%</span>
          </div>
          <SourceLabel source={marginSource} edited={marginEdited} />
        </div>
      </div>

      {/* Save as default — only after the user manually edits something */}
      {eitherEdited && isValid && !defaultSaved && (
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-[12px] text-ink/60 leading-snug">
            Use these as your defaults for future campaigns?
          </p>
          <button
            type="button"
            onClick={handleSaveAsDefault}
            disabled={savingDefault}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-plum hover:text-plum/80 disabled:opacity-50 transition-colors shrink-0"
          >
            {savingDefault ? (
              <>
                <ArrowPathIcon className="w-3 h-3 animate-spin" /> Saving…
              </>
            ) : (
              "Save as default"
            )}
          </button>
        </div>
      )}

      {defaultSaved && (
        <div className="flex items-center gap-1.5 px-1">
          <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
          <p className="text-[12px] text-ink/60">Saved as your default.</p>
        </div>
      )}

      {defaultSaveError && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-200/60 bg-red-50/50">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{defaultSaveError}</p>
        </div>
      )}

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueLabel="Continue"
        continueDisabled={!isValid}
        disabled={disabled}
      />
    </div>
  );
}

function SourceLabel({ source, edited }) {
  if (edited) return <span className="text-[11px] text-ink/40">For this campaign</span>;
  if (source === "shopify_meta") {
    return <span className="text-[11px] text-ink/45">From your Shopify orders (Meta-attributed)</span>;
  }
  if (source === "shopify_all") {
    return <span className="text-[11px] text-ink/45">From your Shopify orders</span>;
  }
  if (source === "manual") {
    return <span className="text-[11px] text-ink/45">From your saved settings</span>;
  }
  return <span className="text-[11px] text-ink/35">&nbsp;</span>;
}
