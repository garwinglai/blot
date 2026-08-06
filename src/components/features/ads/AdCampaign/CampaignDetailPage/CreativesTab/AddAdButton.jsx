"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";

/**
 * "Add ad" on the Ads page. With one ad set it adds straight to it; with more
 * than one it drops a small menu to pick which set the ad joins (an empty box
 * appears under that set, ready to build). Mirrors the "Add an ad set" affordance.
 */
export default function AddAdButton({ adSetNames = [], onAdd, disabled = false, loading = false }) {
  const [open, setOpen] = useState(false);
  const single = adSetNames.length <= 1;

  const handleClick = () => {
    if (loading) return;
    if (single) return onAdd(0);
    setOpen((v) => !v);
  };

  return (
    <div className="relative">
      <Button
        variant="primary"
        size="sm"
        onClick={handleClick}
        disabled={disabled}
        loading={loading}
        className="gap-1.5"
      >
        {!loading && <PlusIcon className="w-4 h-4" />} {loading ? "Adding…" : "Add ad"}
      </Button>
      {open && !single && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-20 w-60 rounded-lg border border-silver/40 bg-paper shadow-lg py-1">
            <p className="px-3 py-1 text-[11px] text-slate/60">Add an ad to…</p>
            {adSetNames.map((name, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onAdd(i);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-ink hover:bg-coal/5 truncate"
                title={name}
              >
                {name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
