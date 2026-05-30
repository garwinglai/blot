"use client";

import { useMetaEmbeddedConnect } from "@/hooks/integrations/useMetaEmbeddedConnect";
import GateRow from "./GateRow";

// Hard gate row for the Facebook page on the user's Meta integration.
// Meta's embedded-signup popup re-collects ad account + page in one flow,
// so the same connect lifecycle as MetaAccountGate fixes this too — picking
// a page in the popup writes page_id back to user_integrations.metadata.
//
// Button visibility rule: only render when the underlying check returned a
// CTA. When Meta isn't usable (cascade case), checkFacebookPageSelected
// returns cta:null and the meta_account row owns the Connect action.
export default function FacebookPageGate({ gate, onConnected }) {
  const { connecting, error, connect } = useMetaEmbeddedConnect({
    onConnected,
    alreadyOk: !!gate?.ok,
  });

  if (!gate) return null;
  if (gate.ok) return <GateRow {...gate} />;

  const showCta = !!gate.cta;
  const cta = showCta
    ? {
        label: gate.cta?.label || "Pick a page",
        loadingLabel: "Opening…",
        loading: connecting,
        onClick: connect,
      }
    : null;

  return (
    <GateRow {...gate} cta={cta}>
      {showCta && error && (
        <p className="text-[12px] text-apricot mt-1.5">{error}</p>
      )}
    </GateRow>
  );
}
