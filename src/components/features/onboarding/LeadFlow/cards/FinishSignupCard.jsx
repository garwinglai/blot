"use client";

import { SCRIPT } from "@/content/onboardingScript";

/**
 * The one door out.
 *
 * ⚠️ THE CARD CARRIES THE WALL, AND THE WALL NAMES ITS NUMBER. An earlier
 * version said "4 fixes waiting for you" over a button reading "See my
 * recommendations", which is a label with no argument under it — nothing on the
 * card said what signing up had to do with seeing them. The sentence and the
 * button now agree: there are N recommendations, and finishing signup is how you
 * read them.
 *
 * ⚠️ THE COUNT IS REAL. It comes back with the audit as `locked_findings`, which
 * is the count of what was stripped server-side, not an estimate. That is the
 * whole reason the wall can name a number instead of saying "more" — see
 * leadStore.toPublicAudit.
 *
 * ⚠️ ZERO IS A RESULT, NOT AN ERROR. A page with nothing to fix still has a
 * brand kit and a full read behind the wall, and the copy says so rather than
 * showing a bare button with no reason attached to it.
 *
 * ⚠️ NO SECOND ACTION. There is deliberately nothing beside this button: no
 * "maybe later", no "email it to me". They already gave us the email at step
 * one, which is exactly what pays for a visitor who leaves here.
 */
export default function FinishSignupCard({ lockedCount, onFinish, busy }) {
  const count = Number(lockedCount) || 0;

  return (
    <div className="mt-2 rounded-lg border border-silver/40 bg-raised p-4">
      <p className="text-sm leading-relaxed text-ink">
        {count > 0 ? SCRIPT.wall.some(count) : SCRIPT.wall.none}
      </p>
      <button
        type="button"
        onClick={onFinish}
        disabled={busy}
        className="mt-3 w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {SCRIPT.ready.cta}
      </button>
    </div>
  );
}
