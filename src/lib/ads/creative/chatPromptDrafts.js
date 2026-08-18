/**
 * Owner-approved image prompts for the CHAT path (issue #8, second half).
 *
 * The campaign path has had this since `approved_ad_scenes`: Blot writes the shot,
 * the owner reads it and says go, and only then does anything render. Chat did not.
 * It generated on the model's own prompt, so the first time the owner saw the
 * decision was after the credits were spent — and dogfooding showed the two paths
 * disagreeing in public, one asking permission and one not.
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
 *     generate_ad (no draft_id)  -> writes a draft, renders NOTHING, returns the prompt
 *     owner reads it, says go
 *     generate_ad (draft_id)     -> renders THAT text, verbatim
 *
 * An edit is not a pipe to the image model either: it writes a NEW draft and comes
 * back for confirmation, same as `revise` on the campaign beat.
 *
 * ⚠️ Tool results do not survive into the next turn (toMessages drops them), so a
 * pending draft has to be read back into the prompt every turn or Blot forgets it
 * ever drafted and starts over. That is `renderChatDraftsBlock`, and it is the same
 * remedy as renderAdScenesBlock and renderPriorResearchBlock.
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
    // ⚠️ THE DRAFT CARRIES ITS OWN PRODUCT. The approval turn is told to pass "draft_id
    // and nothing else", so without this the render had no product to resolve and either
    // bounced on the tool's product-required check or fell through to text-to-image —
    // rendering an approved prompt that says "keep the product exactly as shown" with no
    // product attached. Ids, never urls: signed urls rotate and a stale one is a broken
    // image, so the photo is re-resolved fresh at render time.
    product_ids: Array.isArray(raw.product_ids)
      ? raw.product_ids.filter((p) => typeof p === "string" && p).slice(0, 4)
      : [],
    // ⚠️⚠️ AND ITS ATTACHED REFERENCE, WHICH IS NOT A CATALOG PRODUCT AND HAS NO ID.
    //
    // The rule one comment up — ids, never urls — is right for a catalog photo and does
    // not reach an image the owner dropped into the chat: there is no catalog row to
    // re-resolve it from. So product_ids came back on the approval turn and the
    // ATTACHMENT did not, `hasProductPhoto` went false, and the approved text ("keep the
    // product shown in the provided image exactly as it is") was sent to the image model
    // with no image at all. generateAdImage's own header warns about exactly this — "a
    // model told to preserve a product it cannot see invents one" — and the fix it
    // describes only ever covered the catalog half.
    //
    // Live 2026-08-18: the owner attached a photo of a red knit off-shoulder top and
    // boxy white trousers and approved the shot. What rendered was a draped jersey
    // one-shoulder top and straight linen trousers — the garment written back out of the
    // words in the prompt, because the photo never arrived.
    //
    // These urls are long-lived signed storage urls and the approval turn is seconds
    // later, which is why the video draft already stores its starting frame this way.
    product_image_urls: Array.isArray(raw.product_image_urls)
      ? raw.product_image_urls.filter((u) => typeof u === "string" && u).slice(0, 4)
      : [],
    // ⚠️ THE VIDEO DRAFT CARRIES ITS OWN STARTING FRAME, for the same reason the
    // image draft carries its product: the approval turn is told to pass "draft_id
    // and nothing else", so a frame left out of this shape is gone by the time the
    // clip renders. Any new key MUST be added here or the next read erases it.
    source_image_url: typeof raw.source_image_url === "string" ? raw.source_image_url : null,
    // ⚠️ AND ITS LENGTH, for the same reason again — but this one changes what the
    // clip LOOKS like, not just whether it renders. Duration is the beat budget: a
    // video model interpolates instead of cutting, so a two-beat shot approved at 10s
    // and rendered at 5s morphs between the beats. The approval turn passes only
    // draft_id, so a duration left out of this shape silently becomes 5.
    duration_sec: Number.isFinite(Number(raw.duration_sec)) && Number(raw.duration_sec) > 0
      ? Number(raw.duration_sec)
      : null,
    // ⚠️ AND ITS WORDS. The lines are burned onto the clip after the model returns
    // (see burnTextPlates), so they are part of what the owner approves — the ad they
    // read about has a hook on it. Dropped here, the approval turn renders the same
    // footage silently wordless, which is what the campaign path did once already.
    lines: Array.isArray(raw.lines)
      ? raw.lines.map((l) => String(l || "").trim()).filter(Boolean).slice(0, 3)
      : [],
    // ⚠️ AND WHOSE BRAND IT IS NOT. The owner can say "this one isn't mine, leave my
    // brandkit out of it" — and the approval turn passes draft_id and nothing else, so a
    // flag left out of this shape is gone by render time and the account's logo gets
    // stapled onto an ad for somebody else's product. Same failure as product_ids above.
    for_another_brand: raw.for_another_brand === true,
    // ⚠️ AND WHETHER IT WAS MEANT TO BE WORDLESS. The defect screen can only call text
    // unwanted if it knows none was wanted, and the render turn has no headline, callouts
    // or cta in hand to work it out from — those were arguments to the DRAFTING call.
    // Dropped here, "no text please" silently becomes "text is fine" on the turn that
    // actually makes the picture.
    textless: raw.textless === true,
    created_at: typeof raw.created_at === "string" ? raw.created_at : null,
    rendered_at: typeof raw.rendered_at === "string" ? raw.rendered_at : null,
    // ⚠️ REPLACED BY A NEWER TAKE ON THE SAME SHOT, and therefore no longer awaiting anything.
    // Not the same as rendered: nothing was generated and nothing was charged. Marking it is
    // what keeps the approval beat unambiguous — see pendingChatDrafts.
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
 * ⚠️ NOT THE SIGNED URL, which is the mistake this function exists to prevent. A product photo is
 * re-signed on every resolve, so two drafts of the SAME photo carry different urls (different
 * token, different iat). Keying on the url meant nothing ever matched, nothing was ever retired,
 * and live 2026-08-13 NINE near-identical shots sat pending while every "go" wrote a tenth
 * instead of rendering. This file already says it two hundred lines up — "Ids, never urls: signed
 * urls rotate" — which is exactly the rule that got broken here.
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
 * ⚠️ SUPERSEDED ONES MUST BE EXCLUDED, and this is not tidiness. Live 2026-08-13 EIGHT
 * near-identical shots were pending at once (every "change this" wrote a new one and left the
 * old), and "Yes, render it." wrote a NINTH instead of rendering. Told to render the most
 * recent, the model had eight almost identical candidates in front of it and drafted again;
 * before that it printed two raw hash ids at the owner and asked them to pick.
 *
 * Instructing the model harder had already failed twice, so the ambiguity is removed at its
 * source: asking for a change RETIRES the shot it replaced, leaving exactly one thing to say
 * yes to.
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
 * ⚠️ Without this the beat cannot complete: on the turn the owner says "go", Blot has
 * no record of the draft and no id to pass, so it drafts again and asks again. The
 * campaign path shipped exactly that loop before renderAdScenesBlock existed.
 */
export function renderChatDraftsBlock(drafts) {
  const pending = pendingChatDrafts(drafts);
  if (pending.length === 0) return "";
  // ⚠️ Split by kind, because the block has to name the RIGHT tool. A video draft
  // told to "call generate_ad with that draft_id" sends the approval to the image
  // tool, which has never heard of it — the user says go and nothing renders.
  const videos = pending.filter((d) => d.intent === "video");
  const images = pending.filter((d) => d.intent !== "video");
  const sections = [];
  if (images.length) sections.push(draftSection(images, "picture", "pictures", "generate_ad", "IMAGE PROMPTS"));
  if (videos.length) sections.push(draftSection(videos, "clip", "clips", "generate_reel", "VIDEO SHOTS"));
  return sections.join("\n\n");
}

function draftSection(pending, one, many, tool, heading) {
  // Oldest first, so the LAST entry is the one the user read most recently. That
  // ordering is load-bearing — see the newest-wins rule below.
  const newest = pending[pending.length - 1];
  // ⚠️ THE SUMMARY IS ONLY CARRIED WHEN IT DISAMBIGUATES. With one draft pending
  // there is nothing to tell apart, so the summary is not memory — it is a script,
  // sitting one line above "Do NOT describe it to them again". The tool returns had
  // the same contradiction and lost it: handed the description and told not to
  // describe, the model described. Live 2026-08-13 that turned "Generate it." into
  // the same shot narrated a second time and a second request to approve it.
  //
  // With several pending it earns its place — the model has to say which is which,
  // and the alternative is printing raw hash ids at the user (which it has done).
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
    // ⚠️ THESE ARE EXAMPLES, NOT A PASSWORD. The list used to read
    // `("go", "do it", "looks good")` with nothing marking it as illustrative, and the
    // model treated it as the set of valid approvals. Live 2026-08-13: "Generate it.",
    // "Yes, go ahead." and "Yes. Render it now." were each answered by asking for an
    // explicit "go" — the user was told, in the UI, which word to say. A bare "go"
    // then rendered instantly. Three approvals refused for not matching a string.
    `If the user's last message MEANS yes, call ${tool} again with that draft_id and `
    + "NOTHING else — that renders the exact text they read. Any wording counts: "
    + "\"go\", \"generate it\", \"yes please\", \"render it now\", a bare \"yes\". Read what they "
    + "meant, not which words they used — there is no phrase they have to say, and asking "
    + "them to approve again in different words is never the right move.",
    // ⚠️ AN APPROVAL IS NEVER AMBIGUOUS. Live 2026-08-12, two near-identical shots were
    // pending and "Yes. Render that exact shot now." made Blot stop and ask the user to
    // choose — by printing the two RAW HASH IDS at them. The user cannot tell
    // 374d187ae0f1 from b3d1a610212d, and they had only ever been shown one shot. So the
    // tie is broken here rather than handed to them.
    ...(pending.length > 1
      ? [`An unqualified approval means the MOST RECENT ${one} — that is the one on their `
        + `screen. Render it. Do NOT ask the user which ${one} they meant.`]
      : []),
    // ⚠️ The id is an internal handle, not something a person can read. Same run also
    // printed "Draft 374d187ae0f1" into the chat as if it were a choice a human could make.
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

  // ⚠️ NEVER THROWS. This is called once to park a draft (where the caller checks the
  // result and reports a failure) and once more AFTER a picture has already rendered,
  // just to mark the draft spent. In that second position a throw would turn a
  // successful, already-paid-for image into a tool error, which is the worst possible
  // trade. So every failure comes back as a flag and the caller decides.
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
