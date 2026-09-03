"use client";

import { Button } from "@/components/ui";

/**
 * The two actions, and what each one costs.
 *
 * ⚠️ THE COST IS ON THE BUTTON, NOT IN A TOOLTIP. Sweeping is ~60 provider
 * calls total; resolving Instagram is one call PER BUSINESS. Those are different
 * enough that pressing the wrong one is a real mistake, and a label that hides
 * it is the label being wrong.
 */
export default function SweepControls({
  total, withInstagram, contacted, needsSocials, running, status, error,
  onSweep, onInstagram, onSocials, onStop, disabled,
}) {
  const missing = total - withInstagram;

  return (
    <div className="rounded-xl border border-slate/20 p-4 mb-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => onSweep(1000)} disabled={Boolean(running) || disabled}>
          {total ? "Sweep for more" : "Find 1,000 businesses"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => onInstagram(missing)}
          disabled={Boolean(running) || disabled || missing <= 0}
        >
          Resolve {missing.toLocaleString()} Instagram {missing === 1 ? "handle" : "handles"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => onSocials(needsSocials)}
          disabled={Boolean(running) || disabled || needsSocials <= 0}
        >
          Find socials for {needsSocials.toLocaleString()}
        </Button>
        {running && (
          <button type="button" onClick={onStop} className="text-sm text-slate hover:text-ink underline underline-offset-2">
            Stop after this batch
          </button>
        )}
        {total > 0 && (
          <span className="text-sm text-slate ml-auto">
            {contacted.toLocaleString()} of {total.toLocaleString()} contacted
          </span>
        )}
      </div>

      <p className="text-xs text-slate mt-3">
        Find socials reads each business&rsquo;s own website for their TikTok, LinkedIn
        and Instagram. It is free and takes about a minute per 25 businesses.
        Resolve Instagram is the paid fallback at roughly $0.002 each, worth running
        only on whoever is still missing a handle afterwards.
      </p>

      {status && <p className="text-sm text-ink mt-2">{status}</p>}
      {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </div>
  );
}
