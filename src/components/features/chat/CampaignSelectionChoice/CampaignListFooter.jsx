"use client";

// Last row of the picker when more campaigns exist than are on screen. Scrolling
// to the bottom triggers the same handler, so this doubles as the keyboard and
// no-scroll path rather than being a second way to do the same thing.
export default function CampaignListFooter({ loading, error, remaining, onLoadMore }) {
  if (error) {
    return (
      <div className="px-4 py-3 text-[13px] leading-snug text-slate">
        {error}{" "}
        <button
          type="button"
          onClick={onLoadMore}
          className="font-medium text-plum hover:underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <p className="px-4 py-3 text-[13px] leading-snug text-slate">
        Loading your other campaigns...
      </p>
    );
  }

  return (
    <button
      type="button"
      onClick={onLoadMore}
      className="w-full px-4 py-3 text-left text-[13px] font-medium text-plum hover:bg-slate/5 transition-colors"
    >
      Show more{remaining > 0 ? ` (${remaining} left)` : ""}
    </button>
  );
}
