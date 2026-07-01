/**
 * Build asset-library context for chat system prompt injection. Fires when the assets panel is open,
 * so Blot knows what the user has to work with — how many images/videos, what kinds (logos, product
 * shots, lifestyle), and the most recent files by name — and can answer "what images do I have?",
 * "do I have a logo?", or reference an asset the user names.
 *
 * Read-only and inventory-level: no per-asset signed URLs (chat can't render them and they'd bloat
 * the prompt). Never crashes chat — returns "" on any error.
 */

const ASSET_CAP = 100; // scan window for counts + recency
const RECENT_NAMES = 15; // how many recent file names to actually list

// Strip newlines / control chars / prompt-injection markers from user-controlled file names before
// interpolating into the system prompt.
function sanitize(val) {
  if (val == null) return val;
  return String(val)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\[(SYSTEM|USER|ASSISTANT|TOOL)/gi, "(​$1")
    .replace(/[\x00-\x1F\x7F]/g, "")
    .slice(0, 120)
    .trim();
}

const CATEGORY_LABEL = {
  logo: "logos",
  product: "product shots",
  screenshot: "screenshots",
  hero: "hero images",
  lifestyle: "lifestyle images",
  general: "general",
};

export async function assembleAssetsContext(supabase, userId) {
  try {
    const { data: assets, error } = await supabase
      .from("assets")
      .select("file_name, file_type, asset_category, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(ASSET_CAP);

    if (error) {
      console.error("[assembleAssetsContext] query failed:", error.message);
      return "";
    }

    if (!assets?.length) {
      return [
        "",
        "",
        "[PAGE CONTEXT — ASSETS PANEL OPEN]",
        "The user has the asset library open, but it's empty. If they ask about their assets or want to use an image, tell them there's nothing uploaded yet and offer to help — they can upload files or generate an image in chat.",
      ].join("\n");
    }

    // Aggregate by file type and by category over the scanned window.
    const byType = {};
    const byCategory = {};
    for (const a of assets) {
      const t = a.file_type || "other";
      byType[t] = (byType[t] || 0) + 1;
      if (a.asset_category) byCategory[a.asset_category] = (byCategory[a.asset_category] || 0) + 1;
    }
    const typeParts = Object.entries(byType).map(([t, n]) => `${n} ${t}${n === 1 ? "" : "s"}`);
    const catParts = Object.entries(byCategory)
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => `${n} ${CATEGORY_LABEL[c] || c}`);

    const recent = assets
      .slice(0, RECENT_NAMES)
      .map((a) => sanitize(a.file_name))
      .filter(Boolean);

    const hasLogo = (byCategory.logo || 0) > 0;
    const total = `${assets.length}${assets.length === ASSET_CAP ? "+" : ""}`;

    const lines = [
      "",
      "",
      "[PAGE CONTEXT — ASSETS PANEL OPEN]",
      `The user's asset library has ${total} files: ${typeParts.join(", ")}.`,
    ];
    if (catParts.length) lines.push(`By kind: ${catParts.join(", ")}.`);
    lines.push(`Logo on file: ${hasLogo ? "yes." : "no — if they need one for creative, tell them it's missing."}`);
    if (recent.length) lines.push(`Most recent files: ${recent.join(", ")}.`);
    lines.push(
      "Reason from this inventory and refer to assets by file name. If they ask for something not listed, say it isn't in the library and offer to generate it or have them upload it — never claim an asset exists that isn't here.",
    );

    return lines.join("\n");
  } catch (err) {
    console.error("[assembleAssetsContext] Failed:", err.message);
    return "";
  }
}
