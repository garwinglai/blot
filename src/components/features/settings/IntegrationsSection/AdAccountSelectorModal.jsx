"use client";

import { useEffect, useState } from "react";
import { ChoiceModal } from "@/components/ui";
import { useMetaModalHold } from "@/components/features/tutorial/useMetaModalHold";

const STATUS_LABEL = {
  1: "Active", 2: "Disabled", 3: "Unsettled", 7: "Pending review", 100: "Pending closure", 101: "Closed",
};

/**
 * The owner's default ad account, the first of the two dialogs after connecting Meta.
 *
 * The default is what Blot plans, reads and launches in whenever nothing names a
 * different account, so an owner running two businesses never gets one business's
 * numbers under the other's name. Shown only when several accounts were granted.
 * With one, that account is the default already. See defaultAdAccount.js.
 *
 * ⚠️ The walkthrough hold starts here, at the first dialog. Picking an account makes
 * `metaConnected` true, so a later start lets Blot speak behind the pixel dialog.
 * See useMetaModalHold.
 */
export default function AdAccountSelectorModal({ isOpen, accounts = [], defaultAccountId = null, onSaved, onClose }) {
  const [value, setValue] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  useMetaModalHold(Boolean(isOpen));

  useEffect(() => {
    if (!isOpen) return;
    setValue(defaultAccountId);
    setSaving(false);
    setError(null);
  }, [isOpen, defaultAccountId]);

  const options = accounts.map((a) => ({
    key: a.id,
    label: a.name,
    sublabel: `${a.id} · ${a.currency}`,
    disabled: a.status === 2,
    detail: {
      heading: a.name,
      body: "Blot plans new campaigns, reads results and launches here. A single campaign can still run in another account from its launch review.",
      facts: [
        { label: "Currency", value: a.currency },
        { label: "Status", value: STATUS_LABEL[a.status] || "Unknown" },
        { label: "Pixel", value: a.pixelName || "None saved yet" },
      ],
    },
  }));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/default-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adAccountId: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save your default account");
      await onSaved?.(value);
    } catch (err) {
      setError(err.message || "Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ChoiceModal
      isOpen={isOpen}
      title="Default ad account"
      description="You connected more than one ad account. Pick the one Blot should use unless you say otherwise."
      options={options}
      value={value}
      onChange={setValue}
      onCancel={onClose}
      onContinue={save}
      continueLabel="Save"
      cancelLabel="Not now"
      busy={saving}
      error={error}
    />
  );
}
