"use client";

import { useState } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { Button, Input, SelectPopover } from "@/components/ui";
import { isRename } from "./nodeEdit";

/**
 * The edit step: the name, the ad set an ad sits in, and the way to delete.
 *
 * Save stays disabled until something actually changed, so an owner who opened the
 * dialog to look can close it without wondering whether they wrote anything.
 *
 * "Move to" only shows when there is somewhere to move to. It says Move to, not
 * "Ad set", because a field named after a thing reads as a setting to look at, and
 * this one relocates the ad. Delete sits on the
 * left, apart from Save, and leads to a confirm rather than acting.
 */
export default function EditNodeForm({ target, busy, error, onSave, onAskDelete, onCancel }) {
  const isSet = target.kind === "adset";
  const isCampaign = target.kind === "campaign";
  const [name, setName] = useState(target.shownName);
  const [adSetIndex, setAdSetIndex] = useState(target.kind === "ad" ? target.adSetIndex : null);

  const renamed = isRename(name, target);
  const moved = target.kind === "ad" && adSetIndex !== target.adSetIndex;
  const typed = name.trim();

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (renamed || moved) onSave({ name, adSetIndex }); }}>
      <div className="space-y-4">
        <div>
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder={target.autoName || ""} autoFocus />
          {!isCampaign && (
            <p className="mt-1.5 text-[12px] leading-relaxed text-slate">
              {isSet
                ? `Shows as ${target.ordinal} | ${typed || target.autoName}`
                : typed && typed !== target.autoName
                  ? `Clear it to use the automatic name, ${target.autoName}.`
                  : "The automatic name follows the ad's angle and format."}
            </p>
          )}
        </div>

        {target.kind === "ad" && target.adSetOptions.length > 1 && (
          <div>
            <p className="mb-1 text-sm font-medium text-slate">Move to</p>
            <SelectPopover value={adSetIndex} onChange={setAdSetIndex} options={target.adSetOptions} ariaLabel="Move to ad set" />
          </div>
        )}

        {error && <p className="text-[13px] text-apricot-deep">{error}</p>}
      </div>

      <div className="mt-6 flex items-center gap-3">
        {target.canDelete && (
          <Button variant="danger-subtle" icon={TrashIcon} onClick={onAskDelete} disabled={busy} className="-ml-2">
            {isCampaign ? "Delete campaign" : isSet ? "Delete ad set" : "Delete ad"}
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!renamed && !moved} loading={busy}>Save</Button>
        </div>
      </div>
    </form>
  );
}
