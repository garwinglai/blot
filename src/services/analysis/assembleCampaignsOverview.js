/**
 * Build an account-level campaigns overview for chat system prompt injection. Fires when the
 * campaigns panel is open on the LIST (no specific campaign), so Blot can answer "how are my
 * campaigns doing?", "which is best?", "how many are live?" without the user opening each one.
 *
 * Text-only and capped: status counts + the latest one-line verdict per analyzed campaign (NOT
 * per-ad numbers, NOT the full read — those live behind opening a campaign). Never crashes chat —
 * returns "" on any error.
 */

const OVERVIEW_CAP = 60; // scan window
const READ_CAP = 10; // how many analyzed campaigns to show a verdict for
const NAME_CAP = 15; // how many unanalyzed campaign names to list

// Friendly labels for the campaign status taxonomy; unknown values pass through raw.
const STATUS_LABEL = {
  planning: "in planning",
  in_meta_drafts: "in Meta drafts",
  pushed: "pushed to Meta",
  creatives_approved: "creatives approved",
  live: "live",
  idle: "idle",
  paused: "paused",
  archived: "archived",
};

// Strip newlines / control chars / prompt-injection markers from interpolated strings (campaign
// names are user-controlled; headlines are Blot-written but still bounded for length + safety).
function sanitize(val, max = 200) {
  if (val == null) return val;
  return String(val)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\[(SYSTEM|USER|ASSISTANT|TOOL)/gi, "(​$1")
    .replace(/[\x00-\x1F\x7F]/g, "")
    .slice(0, max)
    .trim();
}

export async function assembleCampaignsOverview(supabase, userId) {
  try {
    const { data: campaigns, error } = await supabase
      .from("campaigns")
      .select("id, name, status, source, meta_campaign_id, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(OVERVIEW_CAP);

    if (error) {
      console.error("[assembleCampaignsOverview] query failed:", error.message);
      return "";
    }

    if (!campaigns?.length) {
      return [
        "",
        "",
        "[PAGE CONTEXT — CAMPAIGNS PANEL OPEN]",
        "The user has the campaigns panel open, but has no campaigns yet. If they ask about performance, tell them there's nothing running and offer to help start one.",
      ].join("\n");
    }

    const onMeta = campaigns.filter((c) => c.meta_campaign_id);
    const offMeta = campaigns.filter((c) => !c.meta_campaign_id);

    // Latest health per on-Meta campaign — headline only (via the JSONB arrow), so we never pull the
    // heavy break_even_signal blob (body / fact_sheet / plan). Isolated so a failure still leaves counts.
    const healthByMeta = {};
    if (onMeta.length) {
      try {
        const { data: healthRows } = await supabase
          .from("campaign_health_scores")
          .select("campaign_id, composite_health, computed_at, headline:break_even_signal->>headline")
          .eq("user_id", userId)
          .in("campaign_id", onMeta.map((c) => c.meta_campaign_id))
          .order("computed_at", { ascending: false });
        for (const r of healthRows || []) {
          if (!healthByMeta[r.campaign_id]) healthByMeta[r.campaign_id] = r; // desc order → first is latest
        }
      } catch (e) {
        console.warn("[assembleCampaignsOverview] health read failed:", e.message);
      }
    }

    const byStatus = {};
    for (const c of onMeta) {
      const s = c.status || "unknown";
      byStatus[s] = (byStatus[s] || 0) + 1;
    }
    const statusParts = Object.entries(byStatus)
      .sort((a, b) => b[1] - a[1])
      .map(([s, n]) => `${n} ${STATUS_LABEL[s] || s}`);

    const lines = ["", "", "[PAGE CONTEXT — CAMPAIGNS PANEL OPEN]"];
    lines.push(
      onMeta.length
        ? `${onMeta.length} campaign${onMeta.length === 1 ? "" : "s"} on Meta: ${statusParts.join(", ")}.`
        : "No campaigns are on Meta yet.",
    );
    if (offMeta.length) {
      lines.push(`Plus ${offMeta.length} Blot plan${offMeta.length === 1 ? "" : "s"} still in progress (in the Plans panel).`);
    }

    // Analyzed campaigns — one-line verdict each. This is the "how are they doing" answer.
    const analyzed = onMeta
      .map((c) => ({ c, h: healthByMeta[c.meta_campaign_id] }))
      .filter((x) => x.h && (x.h.composite_health || x.h.headline));
    if (analyzed.length) {
      lines.push("");
      lines.push(
        `Latest read on ${Math.min(analyzed.length, READ_CAP)} analyzed campaign${analyzed.length === 1 ? "" : "s"}` +
          `${analyzed.length > READ_CAP ? ` (of ${analyzed.length})` : ""}:`,
      );
      for (const { c, h } of analyzed.slice(0, READ_CAP)) {
        const verdict = h.composite_health ? ` [${h.composite_health}]` : "";
        const head = h.headline ? ` — ${sanitize(h.headline, 220)}` : "";
        lines.push(`- "${sanitize(c.name, 120)}"${verdict}${head}`);
      }
    }

    const unanalyzed = onMeta.filter((c) => !healthByMeta[c.meta_campaign_id]);
    if (unanalyzed.length) {
      lines.push("");
      lines.push(
        `${unanalyzed.length} on-Meta campaign${unanalyzed.length === 1 ? "" : "s"} not analyzed yet: ` +
          unanalyzed.slice(0, NAME_CAP).map((c) => `"${sanitize(c.name, 120)}"`).join(", ") +
          `${unanalyzed.length > NAME_CAP ? ", ..." : ""}.`,
      );
    }

    lines.push("");
    lines.push(
      "Reason from this overview. For a specific campaign's numbers, open it or offer to run its report — don't invent metrics beyond the verdicts shown here.",
    );

    return lines.join("\n");
  } catch (err) {
    console.error("[assembleCampaignsOverview] Failed:", err.message);
    return "";
  }
}
