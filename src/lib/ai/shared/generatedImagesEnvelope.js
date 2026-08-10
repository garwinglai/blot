/**
 * Standardized envelope for AI-generated images attached to a chat message.
 *
 * Image-generation tools (background removal, item removal, generated
 * variants, etc.) emit results into `chat_messages.metadata.generated_images`
 * using this shape. The chat UI renders one GeneratedImageCard per entry;
 * each card exposes a Save button which calls the save-generated endpoint.
 *
 * SHAPE (per entry):
 * {
 *   id:                string,             // generation_uuid — stable for dedupe
 *   url:               string,             // storage_url (signed or public)
 *   derivation_type:   string,             // 'bg_removed' | 'item_removed' | 'variant' | 'upscaled' | 'generated' | ...
 *   source_asset_id:   string | null,      // parent_asset_uuid (if derived from existing asset)
 *   saved_to_asset_id: string | null,      // populated on save
 *   generated_at:      string,             // ISO timestamp
 *   width:             number | null,      // optional — caller may include
 *   height:            number | null,
 *   prompt:            string | null,      // when generated from a prompt
 *   generation_prompt: string | null,      // the literal instruction sent to the
 *                                          // image model, when it differs from
 *                                          // the user-facing prompt
 *   creative_context:  object | null,      // creative-phase only — see below
 * }
 *
 * CREATIVE CONTEXT (creative_context) — present only on images Blot generates
 * during the creative phase. It carries everything the "Use this creative"
 * button needs to commit a whole ad box in one click (Option A: fill = commit):
 * {
 *   plan_id:  string (uuid),               // which cohort draft to bind into
 *   ad_index: number | null,               // explicit target box; null = auto-pick by angle
 *   angle:    { label, framework?, awareness_level? },
 *   copy:     { primary_texts[], headlines[], descriptions? },  // generated with the image
 *   cta:      string,
 * }
 * When this is set, the card renders "Use this creative" instead of "Save to
 * library": one click saves the image to assets, then POSTs the asset_id +
 * this context to /api/cohort-drafts/:plan_id/bind. Absent it, the card is a
 * plain library-save (the legacy image-studio behavior).
 *
 * Auto-saved variant: chat uploads (user dropping a file into the chat)
 * are saved immediately; their envelope entries arrive with
 * saved_to_asset_id already populated and `derivation_type: 'upload'`.
 * The UI shows an "Auto-saved" tag instead of a Save button.
 *
 * Pure helpers below — no React, no DB, no IO. Used by both the API
 * route (envelope mutation on save) and the chat UI (renders + save
 * click). Anyone modifying the envelope MUST go through these helpers
 * so the shape stays consistent.
 */

// ── Allowed derivation types ─────────────────────────────────────────────

export const DERIVATION_TYPES = [
  "bg_removed",
  "item_removed",
  "variant",
  "upscaled",
  "generated",
  "provided",   // user's own image used as the ad as-is (no Fal generation)
  "rendered",   // deterministic template render (Puppeteer, no diffusion model)
  "edited",
  "composed",
  "upload",     // user dropped a file into chat — auto-saved
];

// ── Shape validation ─────────────────────────────────────────────────────

/**
 * Defensive shape check for one envelope entry. Returns { valid, reason }.
 * The API route runs this on every entry it receives; the chat UI runs it
 * before rendering so a misshapen entry doesn't crash the message.
 */
export function validateGeneratedImage(entry) {
  if (!entry || typeof entry !== "object") {
    return { valid: false, reason: "entry must be an object" };
  }
  if (typeof entry.id !== "string" || entry.id.length === 0) {
    return { valid: false, reason: "id must be a non-empty string" };
  }
  if (typeof entry.url !== "string" || !/^https?:\/\//.test(entry.url)) {
    return { valid: false, reason: "url must be an http(s) URL" };
  }
  if (typeof entry.derivation_type !== "string") {
    return { valid: false, reason: "derivation_type must be a string" };
  }
  if (entry.source_asset_id != null && typeof entry.source_asset_id !== "string") {
    return { valid: false, reason: "source_asset_id must be a uuid string or null" };
  }
  if (entry.saved_to_asset_id != null && typeof entry.saved_to_asset_id !== "string") {
    return { valid: false, reason: "saved_to_asset_id must be a uuid string or null" };
  }
  if (typeof entry.generated_at !== "string") {
    return { valid: false, reason: "generated_at must be an ISO timestamp string" };
  }
  return { valid: true, reason: null };
}

/**
 * Validate the entire array on a chat_messages.metadata payload.
 * Returns { valid, errors: [{index, reason}] }.
 */
export function validateGeneratedImages(arr) {
  if (arr == null) return { valid: true, errors: [] };
  if (!Array.isArray(arr)) {
    return { valid: false, errors: [{ index: -1, reason: "generated_images must be an array" }] };
  }
  const errors = [];
  arr.forEach((entry, index) => {
    const r = validateGeneratedImage(entry);
    if (!r.valid) errors.push({ index, reason: r.reason });
  });
  return { valid: errors.length === 0, errors };
}

// ── Constructors ─────────────────────────────────────────────────────────

/**
 * Build a fresh envelope entry. Used by image-generation tools so they
 * don't have to remember every field.
 *
 * @param {Object} args
 * @param {string} args.id - stable id (consider crypto.randomUUID())
 * @param {string} args.url - http(s) URL of the generated image
 * @param {string} args.derivation_type - one of DERIVATION_TYPES
 * @param {string} [args.source_asset_id] - parent asset uuid
 * @param {number} [args.width]
 * @param {number} [args.height]
 * @param {string} [args.prompt]
 * @param {string} [args.generation_prompt] - the literal model instruction, when
 *   it differs from the user-facing prompt. Recorded on the asset if saved.
 */
export function makeGeneratedImage({
  id,
  url,
  derivation_type,
  source_asset_id = null,
  width = null,
  height = null,
  prompt = null,
  generation_prompt = null,
  creative_context = null,
  saved_to_asset_id = null,
}) {
  return {
    id,
    url,
    derivation_type,
    source_asset_id,
    // Null on every generated entry — nothing reaches the library until the user
    // clicks Save (or Use this creative). Only the upload path arrives pre-saved.
    saved_to_asset_id,
    generated_at: new Date().toISOString(),
    width,
    height,
    prompt,
    generation_prompt: generation_prompt || null,
    creative_context: creative_context || null,
  };
}

/**
 * Convenience for the upload path: chat-uploaded files arrive
 * pre-saved (the upload route writes to the assets table immediately).
 * Tool callers pass the asset row that came back from /api/assets/upload.
 */
export function makeUploadedImage({ url, asset_id, file_name = null }) {
  return {
    id: asset_id, // upload's asset id is stable; reuse it
    url,
    derivation_type: "upload",
    source_asset_id: null,
    saved_to_asset_id: asset_id,
    generated_at: new Date().toISOString(),
    width: null,
    height: null,
    prompt: null,
    file_name,
  };
}

// ── Mutations (pure) ─────────────────────────────────────────────────────

/**
 * Return a new envelope array with the entry's saved_to_asset_id set.
 * Used by the API route after writing the assets row. Pure: doesn't
 * mutate the input.
 */
export function markEntrySaved(generatedImages, entryId, savedAssetId) {
  if (!Array.isArray(generatedImages)) return generatedImages;
  return generatedImages.map((entry) =>
    entry?.id === entryId
      ? { ...entry, saved_to_asset_id: savedAssetId }
      : entry,
  );
}

/**
 * Return a new envelope array with the entry's url replaced — used when the
 * user edits a chat creative in the Canvas and commits it back onto the same
 * card. Pure: doesn't mutate the input. Every other field (creative_context,
 * derivation_type, saved_to_asset_id) is preserved, so the creative still binds
 * with the same copy/angle, now pointing at the edited image.
 */
export function updateEntryUrl(generatedImages, entryId, newUrl, editPrompt = null) {
  if (!Array.isArray(generatedImages)) return generatedImages;
  return generatedImages.map((entry) => {
    if (entry?.id !== entryId) return entry;
    // New pixels mean the old prompt no longer explains this image. When the
    // edit carried an instruction, that becomes the entry's prompt (and the
    // previous one is kept as `edited_from_prompt` so the chain is readable).
    if (!editPrompt) return { ...entry, url: newUrl };
    return {
      ...entry,
      url: newUrl,
      prompt: editPrompt,
      ...(entry.prompt ? { edited_from_prompt: entry.prompt } : {}),
    };
  });
}

/**
 * Predicate: has this entry been persisted as a library asset?
 */
export function isEntrySaved(entry) {
  return Boolean(entry?.saved_to_asset_id);
}

/**
 * Predicate: was this entry an auto-saved upload (not an AI derivation)?
 */
export function isUploadedEntry(entry) {
  return entry?.derivation_type === "upload";
}

/**
 * Read the creative-phase context off an entry, or null. Only present on
 * images Blot generated during the creative phase (see CREATIVE CONTEXT above).
 */
export function getCreativeContext(entry) {
  const ctx = entry?.creative_context;
  if (!ctx || typeof ctx !== "object") return null;
  if (typeof ctx.plan_id !== "string" || ctx.plan_id.length === 0) return null;
  return ctx;
}

/**
 * Predicate: can this entry be bound into a cohort box via "Use this creative"?
 * True when it carries a creative_context with a plan_id AND hasn't already
 * been committed (we reuse saved_to_asset_id as the "already used" signal —
 * binding always saves to assets first, so a saved entry is a used one).
 */
export function isBindableEntry(entry) {
  return Boolean(getCreativeContext(entry));
}

// ── UI helpers ───────────────────────────────────────────────────────────

/**
 * Friendly label for the derivation type. Used by GeneratedImageCard.
 */
export function derivationLabel(derivation_type) {
  const map = {
    bg_removed:   "Background removed",
    item_removed: "Item removed",
    variant:      "Variant",
    upscaled:     "Upscaled",
    generated:    "Generated",
    provided:     "Your image",
    edited:       "Edited",
    composed:     "Composed",
    upload:       "Uploaded",
  };
  return map[derivation_type] || derivation_type || "Generated image";
}
