"use client";

export const ERROR_PANEL_LINKS = [
  { pattern: /meta.*not (found|connected)|no meta account|connect.*meta/i, panel: "integrations", label: "Connect Meta" },
  { pattern: /no campaigns found|create a campaign first/i, panel: "campaigns", label: "View campaigns" },
  { pattern: /no assets|no images uploaded/i, panel: "assets", label: "Add assets" },
  { pattern: /brand kit.*not set|no brand (kit|colors|identity)/i, panel: "brandkit", label: "Set up brand kit" },
  { pattern: /no products|products not found/i, panel: "products", label: "Add products" },
];

export function getPanelLink(error) {
  for (const { pattern, panel, label } of ERROR_PANEL_LINKS) {
    if (pattern.test(error)) return { panel, label };
  }
  return null;
}

// The "Report a bug" affordance at the foot of the left rail (FeedbackButton). Our-fault errors
// point here so the user has a real way to escalate instead of a dead end.
const REPORT_BUG = 'the "!" (Report a bug) button in the bottom-left';

// Map an internal tool error to a CLIENT-FACING line. The raw error string is
// written for the LLM (to self-correct) and for our logs — it is developer talk
// (UUIDs, [MENTIONS], schema names) and must never reach the user.
//
// Three tiers, checked most-specific first:
//   1. TRANSIENT   — a retry usually clears it.
//   2. USER-FIXABLE — the user can act; say exactly what to do.
//   3. OUR FAULT / UNKNOWN — route to Report a bug so it never dead-ends.
// (Integration-missing errors — no Meta, no products, etc. — never reach here:
//  ChatMessage renders a panel-link button for those via getPanelLink.)
export function toClientMessage(error = "") {
  const e = String(error).toLowerCase();

  // ── 1. Transient — try again ─────────────────────────────────────────
  if (/throttl|rate.?limit|\b429\b|too many requests/.test(e)) {
    return "That hit a busy moment. Give it a few seconds and try again.";
  }
  if (/timeout|timed out|deadline|took too long/.test(e)) {
    return "That took too long to come back. Try again in a moment.";
  }
  if (/network|fetch failed|econn|socket|unreachable/.test(e)) {
    return "I couldn't reach that service just now. Try again in a moment.";
  }

  // ── 2. User-fixable — clear next step ────────────────────────────────
  // Product resolution — the model couldn't match a product, usually because it
  // wasn't @-mentioned so it guessed a wrong (or asset) id. This is the exact
  // case the dogfood hit: "No product with id ..." from consult_product_catalog.
  if (/no product with id|no product matching|product.*not found|no matching product|clarify.*product|ask the user to clarify/.test(e)) {
    return "I couldn't tell which product you mean. Re-tag it with @ (type @ and pick it from the list) and I'll pull its details.";
  }
  // No budget named yet.
  if (/budget.*(missing|required|not (named|set|provided))|no budget named|need a budget/.test(e)) {
    return "I need a budget before I can build this. Tell me a daily or total amount and I'll size the plan.";
  }
  // A draft plan already exists for this chat.
  if (/draft plan already exists|use propose_plan_edit|plan already exists/.test(e)) {
    return "You already have a draft plan in this chat. Start a new chat for a fresh one, or tell me the change and I'll edit this plan.";
  }
  // Budget change is a no-op.
  if (/matches current budget|budget unchanged|nothing to change/.test(e)) {
    return "That's the same budget you already have. Give me a different amount to change it.";
  }
  // Creative-phase preconditions.
  if (/angles?_not_locked|lock .*angles?/.test(e)) {
    return "Lock in the angles first, then I can generate the ads.";
  }
  if (/no_focused_ad|no focused ad|focus (an|the) ad/.test(e)) {
    return "Click the ad you want me to work on first, then ask again.";
  }
  if (/no_approved_seed|approve .*seed/.test(e)) {
    return "Approve at least one image first, then I'll generate the rest to match it.";
  }
  // No image to work from.
  if (/no product image|couldn't find that generated image|generated image.*not found|no image available/.test(e)) {
    return "I don't have an image to work from yet. Share a product photo or ask me to generate one first.";
  }
  // Stale worklist item from an older analysis.
  if (/aged out|hit reanalyze|reanalyze to/.test(e)) {
    return "That item's out of date. Hit Reanalyze on the report and I'll work from the fresh list.";
  }
  // Couldn't turn thin/ambiguous input into a plan.
  if (/couldn't articulate a plan|restating the budget|no_viable_path|couldn't build a plan/.test(e)) {
    return "I couldn't turn that into a plan yet. Restate the product and budget and I'll try again.";
  }
  // Open a campaign first (managing actions with no campaign in scope).
  if (/open a campaign panel first|no campaign in scope|open the campaign/.test(e)) {
    return "Open the campaign you want me to act on first (from the sidebar), then ask again.";
  }

  // ── 3a. Session — a reload usually fixes it ──────────────────────────
  if (/authentication required|unauthenticated|unauthorized|forbidden|session expired|not signed in/.test(e)) {
    return `Your session looks stale. Refresh the page and try again — if it keeps happening, tap ${REPORT_BUG}.`;
  }

  // ── 3b. On us — route to Report a bug ────────────────────────────────
  if (/failed to (create|save|load|update|write|fetch)|database|supabase|\bsql\b|could ?n.?t load|internal error|\b500\b|invalid input syntax|unexpected/.test(e)) {
    return `Something broke on my end. Tap ${REPORT_BUG} and we'll fix it fast.`;
  }
  // Image generation / editing failures (fal.ai).
  if (/couldn'?t (generate|edit|upscale)|generation failed|image (generation|edit) failed|\bfal\b/.test(e)) {
    return `The image tool didn't come back that time. Try once more — if it keeps failing, tap ${REPORT_BUG}.`;
  }

  // ── 3c. Unknown — try again, escalate if it sticks ───────────────────
  return `Something went wrong on my end. Try again in a moment — if it keeps happening, tap ${REPORT_BUG} and we'll jump on it.`;
}

export default function ToolErrorCard({ toolError }) {
  if (!toolError?.error) return null;

  return (
    <div className="mt-2 rounded-lg border border-apricot/40 bg-apricot/5 overflow-hidden">
      <div className="px-3 py-2.5">
        <p className="text-xs font-medium text-apricot">Couldn&apos;t complete</p>
        <p className="mt-0.5 text-xs text-ink">{toClientMessage(toolError.error)}</p>
      </div>
    </div>
  );
}
