"use client";

import { useEffect, useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { refreshCampaignsList } from "@/hooks/campaign/campaignsListKey";
import ProductChoiceModal from "@/components/features/ads/ProductChoiceModal";
import MethodChoiceModal from "./MethodChoiceModal";

/**
 * "+ Campaign" — two questions, then a campaign.
 *
 *   1. Who builds it: Blot, or the owner with Blot alongside.
 *   2. What it advertises. Both paths need this: Blot plans around the
 *      product's economics, and a hand-built campaign seeds its own from them.
 *
 * ⚠️ THE OBJECTIVE IS NOT ASKED HERE. It used to be a third step, and it was the
 * one question in the whole flow that most deserved a second opinion — so
 * putting it behind a modal, on top of the chat, meant the owner had to decide
 * it alone. It is now the first thing on the campaign page, where Blot is
 * reachable (ObjectiveSetupCard). Ask only what the draft cannot exist without.
 *
 * The two paths diverge at the end:
 *   - Blot builds it → NOTHING IS WRITTEN. Blot creates the campaign itself
 *     once it has a plan worth saving (see /api/campaigns/draft's header), so
 *     this hands it the product and starts a fresh chat.
 *   - Owner builds it → POST /api/campaigns/draft saves the draft immediately
 *     and the panel opens it on the builder. Saved before anything is filled in,
 *     on purpose: the owner can leave mid-build and find it in Drafts.
 */
export default function CampaignCreateFlow({ isOpen, onCancel, onDraftCreated, onBlotStarted }) {
  const { brandKit } = useBrandKit();
  const [step, setStep] = useState("method");
  const [method, setMethod] = useState(null);
  const [product, setProduct] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Every open starts at the top. Reopening onto a half-answered flow from
  // last time would silently carry a product the owner has moved on from.
  useEffect(() => {
    if (!isOpen) return;
    setStep("method");
    setMethod(null);
    setProduct(null);
    setBusy(false);
    setError(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const brandName = brandKit?.business?.name || brandKit?.business_name || null;

  function handleProductChosen(chosen) {
    setProduct(chosen);
    if (method === "manual") return createDraft(chosen);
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

  async function createDraft(chosen) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/campaigns/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: chosen?.dbId || null,
          brand_name: brandName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.campaign_id) throw new Error(data?.error || `Couldn't create the campaign (${res.status})`);
      // The draft is saved the moment this returns, and the Drafts tab has to
      // agree — its list is mounted behind the builder the owner is about to
      // land in, so nothing would refetch it and Back would show an empty tab.
      refreshCampaignsList();
      onDraftCreated?.({ campaignId: data.campaign_id, planId: data.plan_id, product: chosen });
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
        busy={busy}
        error={error}
      />
    </>
  );
}
