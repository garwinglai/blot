"use client";

/**
 * The one thing worth saying before the checklist: Meta is the only step that
 * unlocks anything on its own, and the free analysis is the promise the user
 * clicked on the landing page. Everything else on the list is context that
 * makes the output better, which is a weaker reason to act and so gets the
 * quieter second line.
 *
 * It sits beside the list rather than above it so the steps start at the top
 * of the block instead of being pushed down by a paragraph nobody reads twice.
 */
export default function WelcomeTip({ className = "" }) {
  return (
    <aside
      className={`rounded-xl border border-grape/40 bg-grape/10 px-4 py-3.5 text-left ${className}`}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-plum mb-1.5">
        Free analysis
      </p>
      <p className="text-[13px] leading-relaxed text-ink">
        Connect Meta and Blot analyzes your campaigns for free.
      </p>
      <p className="mt-2 text-[12px] leading-relaxed text-slate">
        The rest of the list is context. The more Blot has, the better your
        campaigns and analysis get.
      </p>
    </aside>
  );
}
