"use client";

import { useMetaEmbeddedConnect } from "@/hooks/integrations/useMetaEmbeddedConnect";
import GateRow from "./GateRow";

// Hard gate row for the Meta ad account connection. When failing, clicking
// the CTA fires Meta's embedded-signup popup inline (same path as
// onboarding/settings). The shared useMetaEmbeddedConnect hook owns the
// connect lifecycle + redirect-fallback wiring so this stays presentational.
export default function MetaAccountGate({ gate, onConnected }) {
  const { connecting, error, connect } = useMetaEmbeddedConnect({
    onConnected,
    alreadyOk: !!gate?.ok,
  });

  if (!gate) return null;
  if (gate.ok) return <GateRow {...gate} />;

  const cta = {
    label: gate.cta?.label || "Connect Meta",
    loadingLabel: "Connecting…",
    loading: connecting,
    onClick: connect,
  };

  return (
    <GateRow {...gate} cta={cta}>
      {error && <p className="text-[12px] text-apricot mt-1.5">{error}</p>}
    </GateRow>
  );
}
