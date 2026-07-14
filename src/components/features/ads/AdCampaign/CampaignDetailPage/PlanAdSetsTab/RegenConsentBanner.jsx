"use client";

/**
 * Regenerate-consent banner (BLOT-AD-SETS-PAGE-PLAN.md — the edit→regen rule).
 *
 * When an edit changes what the ads should SAY (objective, offer, destination),
 * the existing creatives may be stale. Blot never silently re-burns generation
 * credits or ships stale ads — it surfaces this and lets the user decide: keep
 * the creatives, or regenerate. Keep is the default (dismiss); Regenerate fires
 * a fresh build.
 */
export default function RegenConsentBanner({ reason, onKeep, onRegenerate, busy }) {
  return (
    <div className="rounded-lg border border-apricot/40 bg-apricot/[0.06] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-ink">Your ads may be out of date</p>
          <p className="text-[11px] text-slate/70 mt-0.5 leading-snug">{reason}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onKeep}
            disabled={busy}
            className="text-[12px] px-2.5 py-1 text-slate hover:text-ink transition-colors disabled:opacity-50"
          >
            Keep them
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busy}
            className="text-[12px] px-3 py-1 rounded-md bg-ink text-paper hover:bg-ink/90 transition-colors disabled:opacity-50"
          >
            {busy ? "Regenerating…" : "Regenerate ads"}
          </button>
        </div>
      </div>
    </div>
  );
}
