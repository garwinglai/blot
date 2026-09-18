/**
 * Every image the owner has shared this conversation, as ONE named list.
 *
 * Why this exists: Blot cannot see pictures, only text, so it needs a handle it
 * can say out loud to mean one particular image. It used to have two, and
 * neither was an identity:
 *   - "image N" restarts at 1 on every message, so "image 1" in turn 1 and
 *     "image 1" in turn 7 were different pictures and "the first one I sent"
 *     resolved to nothing.
 *   - the `#token` was minted against the composer row alone, so it said nothing
 *     about the images already in the conversation.
 * Three separate collectors then each re-guessed which image mattered by
 * recency, which is why a reference the owner had retracted still reached the
 * image model.
 *
 * The manifest replaces the guessing with a fact: a stable name per image, the
 * turn it arrived, and its role. Blot picks from it by name and says which one
 * it picked; nothing has to infer intent from ordering.
 *
 * Pure — no IO.
 */

import { storagePathKey } from "./imageAnnotations";

/** Roles an image can hold. A reference ad is somebody else's; the rest are the owner's. */
export const IMAGE_ROLE = {
  REFERENCE: "reference ad",
  OWN: "your own image",
};

/** Last path segment of a url, minus any query, as a last-resort name. */
function nameFromUrl(url) {
  const path = storagePathKey(url) || "";
  const last = path.split("/").filter(Boolean).pop();
  return last ? decodeURIComponent(last) : "image";
}

/**
 * ⚠️ NAMES MUST BE UNIQUE OR THEY ARE NOT NAMES. Two ads from the same brand,
 * attached in different turns, both arrive called "nike.jpg" — the composer only
 * ever deduped within one row. A collision is settled by the turn each arrived
 * on, which is the thing the owner can actually see and say ("the one from
 * earlier"). The SAME image shared twice is not a collision: it dedupes by
 * storage path, because signed tokens rotate while the path does not.
 *
 * ⚠️ BOTH SIDES OF A COLLISION GET THE TURN, NOT JUST THE LATECOMER. Suffixing
 * only the second leaves the first holding the bare name, so it reads as the
 * real "nike.jpg" and the other as a variant of it — and a bare name then
 * silently resolves to whichever happened to arrive first. When a name is
 * shared, neither owns it. Observed 2026-09-17: Blot introduced two images as
 * "both named the same" and then showed only one carrying a turn.
 */
function assignNames(entries) {
  const holders = new Map();
  for (const e of entries) holders.set(e.rawName, (holders.get(e.rawName) || 0) + 1);
  const taken = new Set();
  for (const e of entries) {
    let name = holders.get(e.rawName) > 1 ? `${e.rawName} (turn ${e.turn})` : e.rawName;
    if (taken.has(name)) {
      let n = 2;
      while (taken.has(`${name} #${n}`)) n += 1;
      name = `${name} #${n}`;
    }
    taken.add(name);
    e.name = name;
    delete e.rawName;
  }
  return entries;
}

/**
 * Build the manifest, oldest turn first so turn numbers read naturally.
 *
 * @param {Object} args
 * @param {Array} [args.history] — prior messages ({ role, metadata })
 * @param {string[]} [args.imageUrls] — urls attached to THIS turn
 * @param {string[]} [args.imageNames] — their names, index for index
 * @param {string[]} [args.referenceImageUrls] — this turn's flagged reference ads
 * @returns {Array<{name: string, url: string, turn: number, role: string, isCurrentTurn: boolean}>}
 */
export function buildImageManifest({
  history = [],
  imageUrls = [],
  imageNames = [],
  referenceImageUrls = [],
} = {}) {
  const entries = [];
  const byPath = new Map();

  const add = ({ url, name, turn, isReference, isCurrentTurn }) => {
    if (!url) return;
    const key = storagePathKey(url);
    if (!key) return;
    const seen = byPath.get(key);
    if (seen) {
      // Same picture, shared again. Keep the original name and turn — that is
      // what the owner has been calling it — but let a later flag settle the
      // role, and always carry the freshest url (signed tokens expire).
      seen.url = url;
      if (isReference) seen.role = IMAGE_ROLE.REFERENCE;
      if (isCurrentTurn) seen.isCurrentTurn = true;
      return;
    }
    const entry = {
      rawName: name || nameFromUrl(url),
      url,
      turn,
      role: isReference ? IMAGE_ROLE.REFERENCE : IMAGE_ROLE.OWN,
      isCurrentTurn: Boolean(isCurrentTurn),
    };
    byPath.set(key, entry);
    entries.push(entry);
  };

  let turn = 0;
  for (const msg of history || []) {
    if (msg?.role !== "user") continue;
    turn += 1;
    const urls = msg?.metadata?.image_urls;
    if (!Array.isArray(urls) || urls.length === 0) continue;
    const names = Array.isArray(msg?.metadata?.image_names) ? msg.metadata.image_names : [];
    const refs = new Set(msg?.metadata?.reference_image_urls || []);
    urls.forEach((url, i) => add({ url, name: names[i], turn, isReference: refs.has(url) }));
  }

  // This turn last, so it carries the highest turn number.
  turn += 1;
  const currentRefs = new Set(referenceImageUrls || []);
  (imageUrls || []).forEach((url, i) =>
    add({ url, name: imageNames[i], turn, isReference: currentRefs.has(url), isCurrentTurn: true }),
  );

  return assignNames(entries);
}

/**
 * The manifest as the block Blot reads. Newest first, because "the one I just
 * sent" is the most common thing meant and should be at the top.
 *
 * ⚠️ THE INSTRUCTION TO NAME ITS CHOICE IS THE POINT, NOT THE LIST. A list alone
 * lets Blot resolve "the first one" silently and be wrong silently. Saying which
 * image it picked puts the choice in front of the owner while it is still cheap
 * to correct — before a paid generation, not after.
 */
export function renderImageManifest(manifest) {
  if (!manifest?.length) return "";
  const lines = [...manifest]
    .reverse()
    .map((e) => {
      const when = e.isCurrentTurn ? "attached to this message" : `shared on turn ${e.turn}`;
      return `  "${e.name}" — ${e.role}, ${when}`;
    })
    .join("\n");
  return (
    `[IMAGES THE OWNER HAS SHARED IN THIS CHAT — every one of them, newest first:\n${lines}\n` +
    `Refer to one by its name exactly as written above, and never renumber this list — ` +
    `a position is not a name, and "the first one" means the earliest turn, not the top row. ` +
    `When they say "the first one", ` +
    `"the one from earlier", "the new one" or point at a picture in words, resolve it ` +
    `against this list rather than assuming they mean the most recent. Say which one you ` +
    `chose, by name, so they can correct you before you spend a generation on it. ` +
    `Everything here stays usable: an image they moved on from is still theirs to come back to.]`
  );
}

/**
 * Find the image Blot named. Tolerant of the `#` the owner types, of case, and
 * of surrounding quotes — but NOT of a name that isn't there: an unknown name is
 * null, so the caller can say what it has instead of generating from a guess.
 */
export function resolveImageByName(manifest, name) {
  if (!name || !manifest?.length) return null;
  const want = String(name).trim().replace(/^[#"']+|["']+$/g, "").toLowerCase();
  if (!want) return null;
  return (
    manifest.find((e) => e.name.toLowerCase() === want) ||
    // A bare name against a turn-disambiguated entry ("nike.jpg" → "nike.jpg (turn 3)").
    // Newest wins, which is the reading that matches "the one I mean".
    [...manifest].reverse().find((e) => e.name.toLowerCase().startsWith(`${want} (turn `)) ||
    null
  );
}

/**
 * Narrow a seed set to just the images Blot named.
 *
 * ⚠️ AN UNKNOWN NAME MUST NOT FALL BACK. Quietly reverting to "everything shared
 * recently" is the exact behaviour this feature exists to end: the owner says
 * "not that one, this one", the name doesn't match, and the retracted image is
 * back in the seed set with nobody told. Unknown names come back to the caller
 * so the tool can stop and say what it actually has.
 *
 * Seeds carry productId grounding the resolver worked out earlier, so a named
 * image that is already a seed keeps its seed object rather than being rebuilt
 * from the manifest entry alone.
 *
 * @returns {{seeds: Array<{url: string, productId: string|null}>, unknown: string[]}}
 */
export function narrowSeedsToNames({ manifest = [], seeds = [], names = [] }) {
  const unknown = [];
  const picked = [];
  for (const name of names) {
    const hit = resolveImageByName(manifest, name);
    if (hit) picked.push(hit);
    else unknown.push(name);
  }
  if (unknown.length) return { seeds: [], unknown };

  const byPath = new Map((seeds || []).map((s) => [storagePathKey(s.url), s]));
  const out = [];
  const used = new Set();
  for (const e of picked) {
    const key = storagePathKey(e.url);
    if (used.has(key)) continue;
    used.add(key);
    out.push(byPath.get(key) || { url: e.url, productId: null });
  }
  return { seeds: out, unknown: [] };
}
