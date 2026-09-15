"use client";

import { useState } from "react";
import { useMetaEmbeddedConnect } from "@/hooks/integrations/useMetaEmbeddedConnect";
import MetaDefaultsFlow from "@/components/features/settings/IntegrationsSection/MetaDefaultsFlow";
import GateRow from "./GateRow";
import GatePickerModal from "./GatePickerModal";
import { useGatePicker } from "@/hooks/launch/useGatePicker";

// Meta ad account gate. Not connected → the embedded-signup popup does the OAuth
// connect (you can't pick an account before granting access), then the default
// account and pixel dialogs, same as connecting from Integrations. Connected →
// a quiet "Change" opens a modal picker of the user's accounts (no OAuth re-run),
// mirroring the pixel/page pickers. That change is for THIS campaign only.
//
// ⚠️ `locked` DROPS BOTH ACTIONS. A pushed campaign lives in one specific ad
// account; re-pinning the plan to another moves nothing at Meta and leaves the
// plan pointing at an account the campaign was never in.
export default function MetaAccountGate({ gate, onConnected, planId, locked = false }) {
  const [open, setOpen] = useState(false);
  // null when closed. Open, it holds the account list the connect saved, so the
  // first dialog opens without waiting on the launch checks or a second request.
  const [defaults, setDefaults] = useState(null);
  const { connecting, error, connect } = useMetaEmbeddedConnect({
    onConnected: async (result) => {
      setDefaults({ accounts: result?.accounts || null });
      await onConnected?.();
    },
    alreadyOk: !!gate?.ok,
  });
  // ⚠️ Rendered on both sides of `gate.ok`. The refresh after connecting flips the
  // gate green while these dialogs are still open, and a branch-local flow would
  // unmount mid-pick.
  const defaultsFlow = (
    <MetaDefaultsFlow
      open={Boolean(defaults)}
      accountsFromConnect={defaults?.accounts}
      planId={planId}
      onDone={() => { setDefaults(null); onConnected?.(); }}
    />
  );

  const picker = useGatePicker({
    isOpen: open,
    listUrl: "/api/integrations/meta/available-accounts",
    listBody: { planId },
    extractItems: (d) =>
      (Array.isArray(d?.accounts) ? d.accounts : []).map((a) => ({
        id: a.id,
        name: a.name || a.id,
        sublabel: [a.id, a.currency].filter(Boolean).join(" · "),
      })),
    extractCurrent: (d) => d?.currentAccountId || null,
    selectUrl: "/api/integrations/meta/select-account",
    buildSelectBody: (id) => ({ adAccountId: id, planId }),
    onDone: onConnected,
    onClose: () => setOpen(false),
  });

  if (!gate) return null;
  // Already on Meta: the account is settled history, so the row is just a fact.
  if (locked) return <GateRow {...gate} locked />;

  // Connected: settled row + "Change" → account picker.
  if (gate.ok) {
    return (
      <>
        <GateRow
          {...gate}
          action={
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="text-[12px] font-medium text-plum hover:underline whitespace-nowrap"
            >
              Change
            </button>
          }
        />
        <GatePickerModal
          isOpen={open}
          onClose={() => setOpen(false)}
          title="Change ad account"
          prompt="Pick the ad account to run this campaign on."
          noun="account"
          emptyHint="Create one in Meta Business Suite, then check again."
          picker={picker}
        />
        {defaultsFlow}
      </>
    );
  }

  // Not connected: OAuth connect (no account list exists yet).
  const cta = {
    label: gate.cta?.label || "Connect Meta",
    loadingLabel: "Connecting…",
    loading: connecting,
    onClick: connect,
  };
  return (
    <>
      <GateRow {...gate} cta={cta}>
        {error && <p className="text-[12px] text-apricot mt-1.5">{error}</p>}
      </GateRow>
      {defaultsFlow}
    </>
  );
}
