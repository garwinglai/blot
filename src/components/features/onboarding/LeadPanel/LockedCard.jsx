"use client";

import { LockClosedIcon } from "@heroicons/react/24/outline";
import { SCRIPT } from "@/content/onboardingScript";

/**
 * The shape of something Blot has and the visitor has not paid for yet. One
 * shell for every wall in the lead flow, so they read as one boundary.
 *
 * ⚠️ Whatever is drawn inside is fake on purpose. A blurred or clipped DOM node still hands its
 * text to devtools, so leadStore strips real content server-side (toPublicAudit,
 * toPublicCompetitors). Never put real content in here.
 *
 * The button label comes from SCRIPT.ready.cta, never from a caller, so every
 * door out says the same words.
 */

/**
 * @param {object} props
 * @param {string} props.text      what is behind the wall, in one or two sentences
 * @param {React.ReactNode} [props.children]  the shape of it
 * @param {boolean} [props.busy]   disables the button while a write is in flight
 * @param {() => void} props.onUnlock
 */
/**
 * Sizing is set here for every wall. These cards are the flow's only ask, so they
 * sit one step above the body copy around them, and no louder.
 */
export default function LockedCard({ text, children, busy = false, onUnlock }) {
  return (
    <div className="rounded-xl border border-silver/30 bg-raised p-5">
      <div className="flex items-start gap-3">
        <LockClosedIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-slate" aria-hidden="true" />
        <p className="text-[14.5px] leading-relaxed text-slate">{text}</p>
      </div>

      {children && <div className="mt-5">{children}</div>}

      <button
        type="button"
        onClick={onUnlock}
        disabled={busy}
        className="mt-5 w-full rounded-lg bg-ink px-4 py-3 text-[15px] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {SCRIPT.ready.cta}
      </button>
    </div>
  );
}
