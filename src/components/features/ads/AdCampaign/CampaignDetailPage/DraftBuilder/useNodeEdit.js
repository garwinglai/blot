"use client";

import { useState } from "react";
import { useCampaigns } from "@/hooks/campaign";
import { describeNode, isRename, landingAfterDelete, overrideFor } from "./nodeEdit";
import { deleteNode, moveAd, renameAd, renameAdSet } from "./nodeRequests";

/**
 * The tree's edit dialog: which node is open in it, whether it is on the form or on
 * the delete confirm, and the writes behind Save and Delete.
 *
 * ⚠️ The delete step works off a SNAPSHOT taken when Delete is pressed. The live
 * description is looked up by index, and a delete shifts every ad set after it up a
 * place, so a live read mid-delete would briefly describe the neighbour.
 *
 * The dialog stays open on a failure, with the reason in it. A closed dialog over a
 * row that did not change reads as a save that worked.
 */
export function useNodeEdit({
  planId, planData, creatives, completeness, node, select,
  campaignId = null, onRenameCampaign = null, onCampaignDeleted = null,
}) {
  // The Drafts list's own delete, so the row leaves that list the moment it goes.
  const { deleteCampaigns } = useCampaigns();
  const [ref, setRef] = useState(null);
  const [doomed, setDoomed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const live = describeNode(ref, { planData, creatives, completeness });
  const target = doomed || live;

  function open(nextRef) {
    setRef(nextRef);
    setDoomed(null);
    setError(null);
  }

  function close() {
    if (busy) return;
    setRef(null);
    setDoomed(null);
    setError(null);
  }

  async function run(work) {
    setBusy(true);
    setError(null);
    try {
      await work();
      setRef(null);
      setDoomed(null);
    } catch (err) {
      setError(err?.message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const save = ({ name, adSetIndex }) => run(async () => {
    if (!live) return;
    const renamed = isRename(name, live);
    if (live.kind === "campaign") {
      if (renamed) await onRenameCampaign?.(name.trim());
      return;
    }
    const override = overrideFor(name, live.autoName);
    if (live.kind === "adset") {
      if (renamed) await renameAdSet(planId, planData, live.index, override);
      return;
    }
    if (Number.isInteger(adSetIndex) && adSetIndex !== live.adSetIndex) await moveAd(planId, live.adIndex, adSetIndex);
    if (renamed) await renameAd(planId, live.adIndex, override);
  });

  const confirmDelete = () => run(async () => {
    if (doomed.kind === "campaign") {
      // Deletes the plan and its draft ads with it, in one transaction on the server.
      if (!campaignId || !(await deleteCampaigns([campaignId]))) {
        throw new Error("Couldn't delete the campaign. Try again.");
      }
      onCampaignDeleted?.();
      return;
    }
    await deleteNode(planId, doomed);
    const next = landingAfterDelete(node, doomed);
    if (next) select(next);
  });

  return {
    target,
    step: doomed ? "delete" : "edit",
    busy,
    error,
    open,
    close,
    save,
    askDelete: () => { setError(null); setDoomed(live); },
    back: () => { if (!busy) { setError(null); setDoomed(null); } },
    confirmDelete,
  };
}
