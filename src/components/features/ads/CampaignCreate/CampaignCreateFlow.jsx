"use client";

import { useEffect, useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import ProductChoiceModal from "@/components/features/ads/ProductChoiceModal";
import MethodChoiceModal from "./MethodChoiceModal";
import ObjectiveChoiceModal from "./ObjectiveChoiceModal";

/**
 * "+ Campaign" — three questions, then a campaign.
 *
 *   1. Who builds it: Blot, or the owner with Blot alongside.
 *   2. What it advertises. Both paths need this: Blot plans around the
 *      product's economics, and a hand-built campaign seeds its own from them.
 *   3. (hand-built only) The objective — the same question Ads Manager asks
 *      first, and the one that decides what everything below it means.
 *
 * The two paths diverge only at the end:
 *   - Blot builds it → NOTHING IS WRITTEN. Blot creates the campaign itself
 *     once it has a plan worth saving (see /api/campaigns/draft's header), so
 *     this hands it the product and starts a fresh chat.
 *   - Owner builds it → POST /api/campaigns/draft creates the draft and the
 *     panel opens it on the builder.
 */
export default function CampaignCreateFlow({ isOpen, onCancel, onDraftCreated, onBlotStarted }) {
  const { brandKit } = useBrandKit();
  const [step, setStep] = useState("method");
  const [method, setMethod] = useState(null);
  const [product, setProduct] = useState(null);
  const [objective, setObjective] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Every open starts at the top. Reopening onto a half-answered flow from
  // last time would silently carry a product the owner has moved on from.
  useEffect(() => {
    if (!isOpen) return;
    setStep("method");
    setMethod(null);
    setProduct(null);
    setObjective(null);
    setBusy(false);
    setError(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const brandName = brandKit?.business?.name || brandKit?.business_name || null;

  function handleProductChosen(chosen) {
    setProduct(chosen);
    if (method === "manual") return setStep("objective");
    // Blot's path: hand it the product by id and let it run its own gather.
    // A fresh chat, because build_campaign refuses to run with a plan already
    // in scope — see handleSend's force_new_conversation.
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: {
        newChat: true,
        mentions: { products: [chosen.dbId] },
        text: `I want to run a new campaign for ${chosen.title}. Ask me whatever you need, then build it.`,
      },
    }));
    onBlotStarted?.(chosen);
  }

  async function createDraft() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/campaigns/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective,
          product_id: product?.dbId || null,
          brand_name: brandName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.campaign_id) throw new Error(data?.error || `Couldn't create the campaign (${res.status})`);
      onDraftCreated?.({ campaignId: data.campaign_id, planId: data.plan_id, product });
    } catch (err) {
      setError(err?.message || "Couldn't create the campaign. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <MethodChoiceModal
        isOpen={step === "method"}
        value={method}
        onChange={setMethod}
        onCancel={onCancel}
        onContinue={() => setStep("product")}
      />
      <ProductChoiceModal
        isOpen={step === "product"}
        currentProductId={product?.dbId || null}
        onCancel={onCancel}
        onSelect={handleProductChosen}
      />
      <ObjectiveChoiceModal
        isOpen={step === "objective"}
        value={objective}
        onChange={setObjective}
        onCancel={onCancel}
        onContinue={createDraft}
        busy={busy}
        error={error}
      />
    </>
  );
}
