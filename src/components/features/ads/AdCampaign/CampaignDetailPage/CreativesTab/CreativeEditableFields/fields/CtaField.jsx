"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import { useRegenPulse } from "../useRegenPulse";
import FieldShell from "./FieldShell";
import { SelectDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";

// ⚠️ Import this, never copy it. The dropdown's options must match the enum
// the plan validates against, or it can offer a CTA push.js can't ship.
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";

const PRETTY = (s) =>
  s.split("_").map((w) => w[0] + w.slice(1).toLowerCase()).join(" ");

export default function CtaField({ planId, adIndex, creative, needed = false, onSaved, onPreviewChange }) {
  const lock = useFieldLock(AD_FIELDS.BUTTON);
  const { value, onChange, commit, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "cta",
    currentValue: creative.cta || "",
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("cta", v || null),
  });
  const { isPulsing, isPending } = useRegenPulse(adIndex, "cta", value);

  return (
    <FieldShell
      needed={needed}
      label="Call to action"
      required
      saving={saving}
      updating={isPending}
      error={error}
      lock={lock}
      info="The words on the ad's button. People expect the page to do what the button says, so pick the one that matches."
    >
      <div className={isPulsing ? "animate-blot-field-pulse rounded-lg" : undefined}>
        <SelectDrawer
          title="Call to action"
          description="The button Meta draws on your ad. Pick the one that matches what the destination actually does — a Shop now on a page with no cart costs you the click and the trust."
          value={value || ""}
          options={META_CTAS.map((c) => ({ value: c, label: PRETTY(c) }))}
          display={value ? PRETTY(value) : "Pick the button label for this ad"}
          disabled={isPending}
          onChange={(next) => { onChange(next || null); commit(); }}
        />
      </div>
    </FieldShell>
  );
}
