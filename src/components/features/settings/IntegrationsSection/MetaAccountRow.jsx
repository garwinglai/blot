"use client";

import { useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import MetaSettingsModal from "./MetaSettingsModal";
import { pixelHealth } from "./pixelHealth";

/**
 * The connected Meta card's one line: the default ad account, and a word about its
 * pixel only when the pixel needs attention. Clicking it opens MetaSettingsModal,
 * where the defaults change and Meta reconnects or disconnects, so the card stays
 * one row tall however much there is to manage.
 *
 * `mt-auto` pins it to the card's bottom edge, in line with the Disconnect button on
 * the cards beside it.
 */
export default function MetaAccountRow({ integration, handlers }) {
  const [open, setOpen] = useState(false);
  const row = integration.userIntegration || {};
  const pixel = pixelHealth(row.metadata);

  return (
    <div className="relative mt-auto pt-3">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left transition-colors hover:bg-ink/5"
      >
        <span className="min-w-0 flex-1 truncate text-sm text-ink">
          {row.metadata?.ad_account_name || row.ad_account_id}
        </span>
        {pixel.warn && <span className={`shrink-0 text-xs ${pixel.tone}`}>{pixel.warn}</span>}
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
      </button>
      <MetaSettingsModal open={open} onClose={() => setOpen(false)} integration={integration} handlers={handlers} />
    </div>
  );
}
