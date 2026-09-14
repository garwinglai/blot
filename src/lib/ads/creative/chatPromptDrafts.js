/**
 * Owner-approved prompts for the CHAT path. Blot writes the shot, the owner reads it
 * and says go, and only then does anything render. Only reels draft (generate_reel).
 * Stills render without a draft.
 *
 * ## Why a separate store from approved_ad_scenes
 *
 * That one is keyed by `ad_index` because a campaign has N ads in a fixed set. A chat
 * request has no ad index and no set: it is one image at a time, sometimes several in
 * a turn, and the same conversation may hold a dozen over its life. So this is keyed
 * by an opaque draft id, and the two never have to agree on a shape.
 *
 * ## The contract
 *
 *     generate_reel (no draft_id)  -> writes a draft, renders NOTHING, returns the prompt
 *     owner reads it, says go
 *     generate_reel (draft_id)     -> renders THAT text, verbatim
 *
 * A change is not a pipe to the model either: it writes a NEW draft and comes back
 * for confirmation.
 *
 * ⚠️ Tool results do not survive into the next turn (toMessages drops them), so a
 * pending draft has to be read back into the prompt every turn or Blot forgets it
 * ever drafted and starts over. That is `renderChatDraftsBlock`, the same remedy as
 * renderAdScenesBlock and renderPriorResearchBlock.
 */

import { createHash } from "crypto";

export const CHAT_DRAFTS_KEY = "image_prompt_drafts";

/** Prompts are long; a sanity ceiling, not a product limit. */
const MAX_PROMPT_CHARS = 4000;
/** Keep the tail of the conversation's drafts, not its whole history. */
const MAX_DRAFTS = 12;

/**
 * A short, stable id derived from the prompt itself.
 *
 * Content-addressed on purpose: re-drafting the identical prompt returns the same id
 * instead of piling up rows, and the id cannot point at a prompt other than the one
 * it was minted from — so "render draft X" can never render text the owner did not
 * read. `Date.now()` would give neither property.
 */
export function draftId(prompt) {
  return createHash("sha256").update(String(prompt || "")).digest("hex").slice(0, 12);
}

function normalizeDraft(raw) {
  const id = typeof raw?.id === "string" ? raw.id : "";
  const prompt = typeof raw?.prompt === "string" ? raw.prompt.trim() : "";
  if (!id || !prompt) return null;
  return {
    id,
    prompt: prompt.slice(0, MAX_PROMPT_CHARS),
    // What the owner is told this picture IS, in plain words. Kept so the turn-memory
    // block can name the pending draft without dumping the whole prompt back.
    summary: typeof raw.summary === "string" ? raw.summary : null,
    intent: typeof raw.intent === "string" ? raw.intent : "ad",
    // ⚠️ The approval turn passes only draft_id, so everything the render needs rides on
    // the draft, and any key left out of this shape is erased on the next read.
    // Product ids, never urls: signed urls rotate, so the photo is re-resolved at render time.
    product_ids: Array.isArray(raw.product_ids)
      ? raw.product_ids.filter((p) => typeof p === "string" && p).slice(0, 4)
      : [],
    // An image attached in chat has no catalog row to re-resolve from, so its long-lived
    // signed storage url is kept. Without it, a prompt that says "keep the product shown"
    // renders with no image and the model invents the product.
    product_image_urls: Array.isArray(raw.product_image_urls)
      ? raw.product_image_urls.filter((u) => typeof u === "string" && u).slice(0, 4)
      : [],
    // The video draft's starting frame.
    source_image_url: typeof raw.source_image_url === "string" ? raw.source_image_url : null,
    // Duration is the beat budget. A video model interpolates instead of cutting, so a
    // two-beat shot approved at 10s and rendered at 5s morphs between the beats.
    duration_sec: Number.isFinite(Number(raw.duration_sec)) && Number(raw.duration_sec) > 0
      ? Number(raw.duration_sec)
      : null,
    // The lines burned onto the clip (see burnTextPlates) are part of what the owner
    // approves. Dropped here, the approved clip renders wordless.
    lines: Array.isArray(raw.lines)
      ? raw.lines.map((l) => String(l || "").trim()).filter(Boolean).slice(0, 3)
      : [],
    // Whether the ad was meant to be wordless. The defect screen can only call text
    // unwanted if it knows none was wanted, and the render turn does not have the
    // drafting call's headline, callouts or cta to work that out.
    textless: raw.textless === true,
    created_at: typeof raw.created_at === "string" ? raw.created_at : null,
    rendered_at: typeof raw.rendered_at === "string" ? raw.rendered_at : null,
    // Replaced by a newer take on the same shot, so not awaiting a go. Not the same as
    // rendered: nothing was generated or charged. See pendingChatDrafts.
    superseded_at: typeof raw.superseded_at === "string" ? raw.superseded_at : null,
  };
}

/** Read the drafts off a conversation row. Always an array. */
export function readChatDrafts(conversation) {
  const raw = conversation?.metadata?.[CHAT_DRAFTS_KEY];
  const list = Array.isArray(raw?.drafts) ? raw.drafts : [];
  return list.map(normalizeDraft).filter(Boolean);
}

/** The draft with this id, or null. Never falls back to "the most recent one". */
export function pickChatDraft(drafts, id) {
  if (!id) return null;
  return (drafts || []).find((d) => d.id === id) || null;
}

/**
 * A STABLE identity for "the same clip, redrafted" — used to retire the take a new one replaces.
 *
 * ⚠️ Not the signed URL. A product photo is re-signed on every resolve, so two drafts of the
 * same photo carry different urls, nothing matches, and stale takes pile up pending.
 *
 * So: the product id when there is one, else the url's PATH with the query stripped off.
 */
export function frameKeyOf(draft) {
  const product = (draft?.product_ids || [])[0];
  if (product) return `product:${product}`;
  const url = typeof draft?.source_image_url === "string" ? draft.source_image_url : "";
  if (!url) return null;
  try {
    const u = new URL(url);
    return `frame:${u.origin}${u.pathname}`;
  } catch {
    return `frame:${url.split("?")[0]}`;
  }
}

/**
 * Drafts the owner has not yet said go to — and has not already replaced.
 *
 * ⚠️ Superseded drafts must be excluded. With several near-identical shots pending, a plain
 * "yes" makes the model draft again or ask the owner to pick between hash ids. Asking for a
 * change retires the shot it replaced, leaving exactly one thing to say yes to.
 */
export function pendingChatDrafts(drafts) {
  return (drafts || []).filter((d) => !d.rendered_at && !d.superseded_at);
}

/**
 * Pure merge → { merged, changed }. A draft is immutable once written: same id means
 * same prompt (the id IS the prompt's hash), so the only field that ever changes is
 * `rendered_at`.
 */
export function mergeChatDrafts(existing, incoming) {
  const current = (Array.isArray(existing) ? existing : []).map(normalizeDraft).filter(Boolean);
  const next = (Array.isArray(incoming) ? incoming : []).map(normalizeDraft).filter(Boolean);
  if (next.length === 0) return { merged: current, changed: false };

  const byId = new Map(current.map((d) => [d.id, d]));
  let changed = false;
  for (const draft of next) {
    const prev = byId.get(draft.id);
    if (prev && prev.rendered_at === draft.rendered_at && prev.superseded_at === draft.superseded_at) continue;
    // Preserve the original created_at when re-writing an existing draft.
    byId.set(draft.id, prev ? { ...draft, created_at: prev.created_at || draft.created_at } : draft);
    changed = true;
  }
  if (!changed) return { merged: current, changed: false };

  // Oldest first, capped from the end so the newest drafts always survive.
  const merged = [...byId.values()].slice(-MAX_DRAFTS);
  return { merged, changed: true };
}

/**
 * The pending drafts as a prompt block — Blot's memory of having drafted.
 *
 * ⚠️ Without this the draft cannot be approved: on the turn the owner says "go", Blot has
 * no record of the draft and no id to pass, so it drafts again and asks again.
 */
export function renderChatDraftsBlock(drafts) {
  const pending = pendingChatDrafts(drafts);
  if (pending.length === 0) return "";
  // ⚠️ Video only. generate_ad takes no draft_id, and some conversations still hold a
  // pending image draft that nothing will ever render. Listing it would tell Blot to
  // answer "go" with a draft_id the tool rejects. A clip is slow and expensive enough
  // that reading the shot first is worth the turn.
  const videos = pending.filter((d) => d.intent === "video");
  if (videos.length === 0) return "";
  return draftSection(videos, "clip", "clips", "generate_reel", "VIDEO SHOTS");
}

function draftSection(pending, one, many, tool, heading) {
  // Oldest first, so the LAST entry is the one the user read most recently. That
  // ordering is load-bearing — see the newest-wins rule below.
  const newest = pending[pending.length - 1];
  // ⚠️ The summary is carried only when it disambiguates. With one draft pending it
  // reads as a script sitting above "Do NOT describe it to them again", and the model
  // narrates the shot a second time. With several, the model needs it to tell them
  // apart without printing raw hash ids.
  const disambiguating = pending.length > 1;
  const lines = pending.map(
    (d) => `- draft_id "${d.id}"${disambiguating && d.summary ? `: ${d.summary}` : ""}`
      + (d === newest && disambiguating ? "  <- MOST RECENT, the one they just read" : ""),
  );
  return [
    `[${heading} AWAITING THE USER'S GO]`,
    ...lines,
    "You already wrote and showed the user " + (pending.length === 1 ? `this ${one}` : `these ${many}`)
    + ", and nothing has been generated. You cannot see it in the history above, but it is saved.",
    // ⚠️ These are examples, not a password. Unmarked, a list of phrases reads to the
    // model as the only valid approvals, and it refuses a plain "yes" to ask for "go".
    `If the user's last message MEANS yes, call ${tool} again with that draft_id and `
    + "NOTHING else — that renders the exact text they read. Any wording counts: "
    + "\"go\", \"generate it\", \"yes please\", \"render it now\", a bare \"yes\". Read what they "
    + "meant, not which words they used — there is no phrase they have to say, and asking "
    + "them to approve again in different words is never the right move.",
    // ⚠️ An approval is never ambiguous. The owner has seen one shot on screen and cannot
    // tell hash ids apart, so the tie is broken here rather than handed to them.
    ...(pending.length > 1
      ? [`An unqualified approval means the MOST RECENT ${one} — that is the one on their `
        + `screen. Render it. Do NOT ask the user which ${one} they meant.`]
      : []),
    // ⚠️ The id is an internal handle, not something a person can read.
    `NEVER show a draft_id to the user or ask them to pick one — it is an internal handle. `
    + `If you truly must distinguish two ${many}, describe them in plain words.`,
    `If they asked for a change, call ${tool} with the change described and no draft_id: `
    + "that writes a new draft to show them. Never render a change they have not seen.",
    `Do NOT describe the ${one} to them again, and do NOT start over.`,
  ].join("\n");
}

/**
 * Persist drafts onto the conversation.
 *
 * Fresh-read-before-write, touching ONLY this key, so a parallel turn's metadata
 * survives (same contract as persistSharedAssetIds and persistApprovedScenes).
 * Returns { persisted } — a caller must NOT treat a failed write as an approval.
 */
export async function persistChatDrafts({
  supabase, userId, conversationId, conversation, drafts,
}) {
  if (!supabase || !userId || !conversationId) return { persisted: false, skipped: "missing_args" };
  const incoming = (Array.isArray(drafts) ? drafts : []).map(normalizeDraft).filter(Boolean);
  if (incoming.length === 0) return { persisted: false, skipped: "no_drafts" };

  // ⚠️ Never throws. It is also called AFTER a render, to mark the draft spent, and a
  // throw there would turn a successful, paid render into a tool error. Every failure
  // comes back as a flag and the caller decides.
  try {
    const { data: fresh, error: readErr } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .eq("user_id", userId)
      .maybeSingle();
    if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

    const freshMeta = fresh.metadata || {};
    const existing = Array.isArray(freshMeta[CHAT_DRAFTS_KEY]?.drafts)
      ? freshMeta[CHAT_DRAFTS_KEY].drafts
      : [];
    const { merged, changed } = mergeChatDrafts(existing, incoming);
    if (!changed) return { persisted: false, skipped: "no_change" };

    const nextMeta = { ...freshMeta, [CHAT_DRAFTS_KEY]: { drafts: merged } };
    const { error: writeErr } = await supabase
      .from("conversations")
      .update({ metadata: nextMeta })
      .eq("id", conversationId)
      .eq("user_id", userId);
    if (writeErr) return { persisted: false, skipped: "write_failed" };

    // Mirror in-memory so the rest of this turn sees what it just wrote.
    if (conversation) conversation.metadata = nextMeta;
    return { persisted: true, count: merged.length };
  } catch (err) {
    console.warn("[persistChatDrafts] failed:", err?.message);
    return { persisted: false, skipped: "threw" };
  }
}
