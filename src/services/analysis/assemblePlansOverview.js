/**
 * Build an overview of the user's Blot-built plans for chat system prompt injection. Fires when the
 * Plans panel is open on the LIST (no specific plan), so Blot can answer "how many plans do I have?",
 * "which are still drafts?", "what have I launched?", "what did I work on most recently?".
 *
 * Plans = every campaign Blot authored (source != "imported"), across its whole lifecycle (planning →
 * drafts → live → paused). Text-only and capped: counts by lifecycle status + the most recently
 * edited plans by name. Never crashes chat — returns "" on any error.
 */

const OVERVIEW_CAP = 60; // scan window
const NAME_CAP = 15; // how many recent plans to list by name

// Friendly labels for the plan lifecycle statuses; unknown values pass through raw.
const STATUS_LABEL = {
  planning: "in planning",
  in_meta_drafts: "in Meta drafts",
  creatives_approved: "creatives approved",
  pushed: "pushed to Meta",
  live: "live",
  idle: "idle",
  paused: "paused",
  archived: "archived",
};

function sanitize(val, max = 120) {
  if (val == null) return val;
  return String(val)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\[(SYSTEM|USER|ASSISTANT|TOOL)/gi, "(​$1")
    .replace(/[\x00-\x1F\x7F]/g, "")
    .slice(0, max)
    .trim();
}

export async function assemblePlansOverview(supabase, userId) {
  try {
    const { data: campaigns, error } = await supabase
      .from("campaigns")
      .select("id, name, status, source, created_at, updated_at")
      .eq("user_id", userId)
      .neq("source", "imported") // Blot-built plans only; imported Meta campaigns live in Campaigns
      .order("created_at", { ascending: false })
      .limit(OVERVIEW_CAP);

    if (error) {
      console.error("[assemblePlansOverview] query failed:", error.message);
      return "";
    }

    if (!campaigns?.length) {
      return [
        "",
        "",
        "[PAGE CONTEXT — PLANS PANEL OPEN]",
        "The user has the Plans panel open, but hasn't built any plans yet. If they ask, tell them there are no plans and offer to help start one.",
      ].join("\n");
    }

    // "Last edited" — content edits bump campaign_plans.updated_at, while campaigns.updated_at only
    // moves on status changes. Match the Plans table's ordering so recency is accurate. Isolated so a
    // failure still leaves the counts + names.
    const editedByEntity = {};
    try {
      const { data: planRows } = await supabase
        .from("campaign_plans")
        .select("campaign_entity_id, updated_at")
        .eq("user_id", userId)
        .not("campaign_entity_id", "is", null);
      for (const r of planRows || []) {
        const prev = editedByEntity[r.campaign_entity_id];
        if (r.updated_at && (!prev || r.updated_at > prev)) editedByEntity[r.campaign_entity_id] = r.updated_at;
      }
    } catch (e) {
      console.warn("[assemblePlansOverview] plan-edit read failed:", e.message);
    }

    const withEdited = campaigns
      .map((c) => ({ ...c, edited: editedByEntity[c.id] || c.updated_at || c.created_at }))
      .sort((a, b) => (a.edited < b.edited ? 1 : a.edited > b.edited ? -1 : 0)); // most recent edit first

    const byStatus = {};
    for (const c of withEdited) {
      const s = c.status || "unknown";
      byStatus[s] = (byStatus[s] || 0) + 1;
    }
    const statusParts = Object.entries(byStatus)
      .sort((a, b) => b[1] - a[1])
      .map(([s, n]) => `${n} ${STATUS_LABEL[s] || s}`);

    const lines = ["", "", "[PAGE CONTEXT — PLANS PANEL OPEN]"];
    lines.push(`The user has ${withEdited.length} Blot-built plan${withEdited.length === 1 ? "" : "s"}: ${statusParts.join(", ")}.`);
    lines.push("");
    lines.push(`Most recently edited${withEdited.length > NAME_CAP ? ` (${NAME_CAP} of ${withEdited.length})` : ""}:`);
    for (const c of withEdited.slice(0, NAME_CAP)) {
      lines.push(`- "${sanitize(c.name)}" [${STATUS_LABEL[c.status] || c.status || "unknown"}]`);
    }
    lines.push("");
    lines.push(
      "Reason from this list. To discuss or edit a specific plan, open it (or offer to) — this overview has names + statuses, not the plan's details.",
    );

    return lines.join("\n");
  } catch (err) {
    console.error("[assemblePlansOverview] Failed:", err.message);
    return "";
  }
}
