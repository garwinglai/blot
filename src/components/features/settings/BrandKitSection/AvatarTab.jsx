"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import ChipInput from "../../brand/BrandFeedstockSection/ChipInput";
import FieldHeader from "../../brand/BrandFeedstockSection/FieldHeader";
import { LockToggle, lockPropsFor } from "../../brand/LockToggle";
import { isItemLocked } from "@/lib/brand/lockedFields";
import { VALUE_PROP_MAX_CHARS, VALUE_PROP_MAX_ITEMS } from "@/lib/brand/whatYouSell";

/**
 * Brand Kit → What you sell. The file and the "avatar" key are older than the
 * tab: saved links still open it by that key.
 *
 * "What it does" comes from the website scan and is the owner's to correct. The
 * limits match the clamp the API route applies on write (lib/brand/whatYouSell).
 * Each item can be locked on its own, so a re-import keeps it and refreshes the
 * rest. The pre-signup panel renders this tab too, and its kit cannot lock.
 */
export default function AvatarTab({ brandKit, scrapeGaps = null }) {
  const listLock = lockPropsFor(brandKit, "value_props", "What it does");
  const canLockItems = Boolean(listLock) && typeof brandKit.toggleValuePropLock === "function";

  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="avatar" />

      <div className="space-y-6">
        <div>
          <FieldHeader
            title="What it does"
            action={listLock && <LockToggle {...listLock} />}
            right={
              <span className="text-xs text-slate">
                {(brandKit.valueProps || []).length}/{VALUE_PROP_MAX_ITEMS}
              </span>
            }
          />
          <ChipInput
            items={brandKit.valueProps || []}
            onChange={brandKit.updateValueProps}
            placeholder="e.g. Machine washable"
            maxItems={VALUE_PROP_MAX_ITEMS}
            maxLength={VALUE_PROP_MAX_CHARS}
            isItemLocked={canLockItems ? (item) => isItemLocked(brandKit.lockedFields, item) : undefined}
            onToggleItemLock={canLockItems ? brandKit.toggleValuePropLock : undefined}
          />
        </div>
      </div>
    </>
  );
}
