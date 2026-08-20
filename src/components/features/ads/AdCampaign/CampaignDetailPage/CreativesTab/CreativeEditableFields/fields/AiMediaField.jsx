"use client";

import { useMemo } from "react";
import { useAssets } from "@/hooks/brand";
import FieldShell from "./FieldShell";
import { disclosureForCreative } from "@/lib/ads/creative/aiMediaDisclosure";

/**
 * Meta's "Ad includes media created or edited with AI", as an ANSWER not a box.
 *
 * ⚠️ IT IS DELIBERATELY NOT A CHECKBOX. Meta does not expose this field in the
 * Marketing API — probed across v21/v23/v24 on a live account, see
 * lib/ads/creative/aiMediaDisclosure.js — so a checkbox here would be a control
 * that changes nothing, and the owner would find their ad unticked on Meta after
 * ticking it in Blot. Blot knows the answer for every ad; the tick is one click
 * in Ads Manager, and this is the line that makes it a click instead of a
 * judgement call.
 */
export default function AiMediaField({ creative }) {
  const { rawAssets } = useAssets();
  const assetsById = useMemo(
    () => Object.fromEntries((rawAssets || []).map((a) => [a.id, a])),
    [rawAssets],
  );
  const { discloses, certain, reason } = disclosureForCreative(creative, assetsById);

  return (
    <FieldShell
      label="Media created or edited with AI"
      info="Meta asks advertisers to declare AI-made pictures. Ticking it may add an AI info label to the ad."
      as="div"
    >
      <div className="rounded-md border border-slate/25 bg-paper px-3 py-2 text-[12px] leading-snug">
        <p className="text-ink font-medium">
          {discloses ? "Tick this box in Ads Manager" : "Leave this box unticked"}
          {discloses && !certain && <span className="text-slate font-normal"> (to be safe)</span>}
        </p>
        <p className="text-slate mt-0.5">{reason}</p>
        {discloses && (
          <p className="text-slate/70 mt-1">
            Meta has no way for Blot to set this when it pushes, so it is the one thing on this ad you tick yourself.
          </p>
        )}
      </div>
    </FieldShell>
  );
}
