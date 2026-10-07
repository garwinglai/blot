"use client";

import { ChevronRightIcon } from "@heroicons/react/20/solid";
import { timeAgo } from "@/lib/utils/timeAgo";
import { tidyCampaignName } from "@/lib/ads/plan/campaignDisplayName";

// Dot color by notification type, grouped by what the user should feel:
//   apricot = needs attention   sage = good news   grape = routine/watch
//   plum = a recommended action.  Covers every type producers actually emit —
//   an unmapped type falls to a neutral slate dot rather than looking "normal".
const SEVERITY_COLORS = {
  // needs attention
  critical: "bg-apricot",
  warning: "bg-apricot",
  meta_webhook: "bg-apricot", // ad rejected / account restricted / spend cap
  audience_too_small: "bg-apricot",
  alert: "bg-apricot", // the hourly spend watch: rejected, stopped, over spending, limits
  low_credits: "bg-apricot",
  trial_ended: "bg-apricot", // credits run out in a few days, then the agent stops
  // good news
  meta_review_approved: "bg-sage",
  audience_ready: "bg-sage",
  // routine / performance watch
  watch: "bg-grape",
  plan_watch: "bg-grape",
  stale_analysis: "bg-grape", // "time for a fresh read" nudge
  scheduled_report: "bg-grape", // the morning report the owner asked for
  info: "bg-grape",
  diagnosis: "bg-grape",
  blot_auto: "bg-grape",
  // a recommended action
  action: "bg-plum",
  activation: "bg-plum", // onboarding nudge — run your first analysis
};



// Lead with the ALERT, demote the campaign to a subtitle — consistently, across
// every producer. Prefer the structured metadata.campaign_name (new producers):
// strip it off the title if still embedded, use it as the subtitle. Fall back to
// the legacy "Campaign | … : Headline" colon format for older rows. No campaign
// context at all → the title is simply the headline.
function deriveDisplay(notification) {
  const title = notification.title || "";
  const metaName = notification.metadata?.campaign_name || null;

  if (metaName) {
    let headline = title;
    if (title.startsWith(metaName)) {
      headline = title.slice(metaName.length).replace(/^[\s:|·—-]+/, "").trim() || title;
    }
    return { headline, context: tidyCampaignName(metaName) };
  }

  const i = title.indexOf(": ");
  if (i > -1 && title.slice(0, i).includes(" | ")) {
    return { headline: title.slice(i + 2), context: tidyCampaignName(title.slice(0, i)) };
  }
  return { headline: title, context: null };
}

export default function NotificationItem({ notification, onChat, onMarkDone, isRead = false }) {
  const dotColor = SEVERITY_COLORS[notification.type] || "bg-slate/40";
  const { headline, context } = deriveDisplay(notification);

  const handleMarkDone = (e) => {
    e.stopPropagation();
    onMarkDone(notification);
  };

  return (
    <button
      type="button"
      onClick={() => onChat(notification)}
      className={`group relative w-full text-left px-4 py-3 border-b border-slate/10 last:border-b-0 hover:bg-grape/[0.04] transition-colors cursor-pointer ${isRead ? "opacity-60" : ""}`}
    >
      <div className="flex items-start gap-2.5 pr-7">
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 mt-[6px] ${isRead ? "bg-slate/25" : dotColor}`} />
        <div className="flex-1 min-w-0">
          <p className={`text-[13px] text-ink leading-snug ${isRead ? "font-medium" : "font-semibold"}`}>{headline}</p>
          {context && (
            <p className="text-[11px] text-slate mt-0.5 truncate">{context}</p>
          )}
          {notification.body && (
            <p className="text-xs text-slate mt-1 line-clamp-2 leading-snug">{notification.body}</p>
          )}
          <p className="text-[11px] text-slate mt-1.5">{timeAgo(notification.created_at)}</p>
        </div>
      </div>

      {/* Persistent chevron — the "this opens the campaign" cue. */}
      <ChevronRightIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate/25 group-hover:text-slate transition-colors" />

      {/* Mark as done — always visible, button-like, tucked top-right. Clears the
          notification once the issue is handled (a check reads as "resolved"). */}
      <span
        role="button"
        tabIndex={0}
        onClick={handleMarkDone}
        onKeyDown={(e) => e.key === "Enter" && handleMarkDone(e)}
        title="Mark as done"
        className="absolute right-1.5 top-1.5 p-1 rounded-md text-slate hover:text-sage hover:bg-sage/10 transition-colors cursor-pointer"
        aria-label="Mark as done"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 7.5l3 3 6-6.5" />
        </svg>
      </span>
    </button>
  );
}
