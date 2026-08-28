"use client";

import { useEffect, useState } from "react";
import ProductChoiceModal from "@/components/features/ads/ProductChoiceModal";
import MethodChoiceModal from "./MethodChoiceModal";
import { useCreateManualDraft } from "./useCreateManualDraft";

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
 * `initialMethod` skips question 1 — chat asks the same fork with its own card
 * (BuildMethodChoice) and opens this already answered, so the owner is never
 * made to pick the same option twice.
 *
 * The two paths diverge at the end:
 *   - Blot builds it → NOTHING IS WRITTEN. Blot creates the campaign itself
 *     once it has a plan worth saving (see /api/campaigns/draft's header), so
 *     this hands it the product and starts a fresh chat.
 *   - Owner builds it → POST /api/campaigns/draft saves the draft immediately
 *     and the panel opens it on the builder. Saved before anything is filled in,
 *     on purpose: the owner can leave mid-build and find it in Drafts.
 */
export default function CampaignCreateFlow({ isOpen, initialMethod = null, onCancel, onDraftCreated, onBlotStarted }) {
  const { createDraft, busy, error, reset } = useCreateManualDraft();
  const [step, setStep] = useState(initialMethod ? "product" : "method");
  const [method, setMethod] = useState(initialMethod);
  const [product, setProduct] = useState(null);

  // Every open starts at the top. Reopening onto a half-answered flow from
  // last time would silently carry a product the owner has moved on from.
  useEffect(() => {
    if (!isOpen) return;
    setStep(initialMethod ? "product" : "method");
    setMethod(initialMethod);
    setProduct(null);
    reset();
  }, [isOpen, initialMethod, reset]);

  if (!isOpen) return null;

  function handleProductChosen(chosen) {
    setProduct(chosen);
    if (method === "manual") return startManualDraft(chosen);
    // Blot's path: hand it the product by id and let it run its own gather.
    // A fresh chat, because build_campaign refuses to run with a plan already
    // in scope — see handleSend's force_new_conversation.
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: {
        newChat: true,
        mentions: { products: [chosen.dbId] },
        // The fork was just answered in the modal. Without this the fresh chat
        // reads "build me a campaign" as an unanswered ask and puts the same two
        // buttons up again (see the route's build-method short-circuit).
        buildMethod: "blot",
        text: `I want to run a new campaign for ${chosen.title}. Ask me whatever you need, then build it.`,
      },
    }));
    onBlotStarted?.(chosen);
  }

  async function startManualDraft(chosen) {
    if (busy) return;
    const created = await createDraft(chosen);
    if (created) onDraftCreated?.(created);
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
