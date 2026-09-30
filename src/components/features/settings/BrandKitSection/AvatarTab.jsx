"use client";

import { Input } from "@/components/ui";
import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import ChipInput from "../../brand/BrandFeedstockSection/ChipInput";
import FieldHeader from "../../brand/BrandFeedstockSection/FieldHeader";
import {
  TAGLINE_MAX_CHARS,
  VALUE_PROP_MAX_CHARS,
  VALUE_PROP_MAX_ITEMS,
} from "@/lib/brand/whatYouSell";

/**
 * Brand Kit → What you sell. The file and the "avatar" key are older than the
 * tab: saved links still open it by that key.
 *
 * Both fields come from the website scan and are the owner's to correct. The
 * limits match the clamp the API route applies on write (lib/brand/whatYouSell).
 */
export default function AvatarTab({ brandKit, scrapeGaps = null }) {
  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="avatar" />

      <div className="space-y-6">
        <div>
          <FieldHeader title="Tagline" />
          <Input
            aria-label="Tagline"
            value={brandKit.tagline || ""}
            onChange={(e) => brandKit.updateTagline(e.target.value)}
            maxLength={TAGLINE_MAX_CHARS}
            placeholder="e.g. Shoes made from sheep wool"
            className="max-w-md"
          />
        </div>

        <div>
          <FieldHeader
            title="What it does"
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
          />
        </div>
      </div>
    </>
  );
}
