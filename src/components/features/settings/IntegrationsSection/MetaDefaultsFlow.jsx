"use client";

import { useEffect, useRef, useState } from "react";
import { useMetaAccounts, readMetaAccounts } from "@/hooks";
import { useMetaModalHold } from "@/components/features/tutorial/useMetaModalHold";
import AdAccountSelectorModal from "./AdAccountSelectorModal";
import PixelSelectorModal from "./PixelSelectorModal";

/**
 * The two dialogs after connecting Meta: the default ad account, then the default pixel.
 *
 * Both places Meta connects from use this, the Integrations panel and a campaign's
 * launch review, so neither can skip a step. The account dialog only appears when
 * several accounts were granted. With one, that account is the default already and
 * the flow opens on the pixel. Also opened by "Change" on the Meta card.
 *
 * ⚠️ Holds the walkthrough for the whole flow, including the gap between the two
 * dialogs while accounts reload. See useMetaModalHold.
 *
 * `accountsFromConnect` is the account list the connect just saved, in the shape
 * GET /accounts returns (metaAccountsPayload). With it, the first dialog opens the
 * moment the connect's loading ends. `startAt="pixel"` opens on the pixel dialog, for
 * changing only the pixel.
 */
export default function MetaDefaultsFlow({ open, accountsFromConnect = null, startAt = null, planId = null, onDone, onGoToCampaigns = null }) {
  const { accounts, mutate } = useMetaAccounts();
  const [step, setStep] = useState(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useMetaModalHold(Boolean(open));

  useEffect(() => {
    if (!open) { setStep(null); return undefined; }
    if (startAt === "pixel") { setStep("pixel"); return undefined; }
    let cancelled = false;
    const begin = (data) => {
      if (cancelled) return;
      if (!data) return setStep("pixel"); // unreadable, the pixel dialog shows the error
      const count = data.accounts?.length || 0;
      if (count === 0) return onDoneRef.current?.();
      setStep(count > 1 ? "account" : "pixel");
    };
    /**
     * ⚠️ Never the cached list after a connect. The connect rewrote every Meta row, and
     * the Integrations tab has just cleared the whole Meta cache, so the cache holds
     * either nothing or the accounts from before. The connect's own list is written
     * over it instead. With no list (Change on the card, a popup connect), read it
     * directly, never through `mutate()`. See readMetaAccounts.
     */
    const seed = (data) => {
      if (data && !cancelled) mutate(data, { revalidate: false });
      begin(data);
    };
    if (accountsFromConnect) seed(accountsFromConnect);
    else readMetaAccounts().then(seed);
    return () => { cancelled = true; };
  }, [open, accountsFromConnect, startAt, mutate]);

  const finish = () => {
    setStep(null);
    onDoneRef.current?.();
  };

  return (
    <>
      <AdAccountSelectorModal
        isOpen={step === "account"}
        accounts={accounts}
        // Only a default the owner actually picked. Pre-selecting the oldest account
        // would let a click-through choose for them.
        defaultAccountId={accounts.find((a) => a.isDefault)?.id || null}
        onSaved={async () => { const data = await readMetaAccounts(); if (data) mutate(data, { revalidate: false }); setStep("pixel"); }}
        onClose={finish}
      />
      <PixelSelectorModal
        isOpen={step === "pixel"}
        planId={planId}
        onSelect={finish}
        onGoToCampaigns={onGoToCampaigns ? () => { finish(); onGoToCampaigns(); } : null}
        onClose={finish}
      />
    </>
  );
}
