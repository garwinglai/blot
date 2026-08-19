/**
 * Write the parts of a regeneration proposal the user kept.
 *
 * Copy fields all live under the cohort draft's single `copy` row, so they go
 * out as ONE patch — three separate PATCHes to the same row would race and the
 * last writer would win, silently dropping the other two. CTA and the media
 * rows are their own rows and go out on their own.
 *
 * Every patch carries `if_matches`: the value the proposal was drafted against.
 * A proposal is a snapshot of a moment, and the user can spend that moment
 * typing in the form or approving a different card. If the ad moved, the write
 * is refused (409) and we surface what moved rather than overwrite it. `force`
 * drops the guard, for when the user has seen the conflict and chosen anyway.
 *
 * Pure network + shaping; the card owns the UI and the window events.
 */

/** A write refused because the ad moved. Carries what moved, for the prompt. */
export class RowChangedError extends Error {
  constructor(conflicts) {
    super("The ad changed since this was drafted.");
    this.name = "RowChangedError";
    this.conflicts = conflicts || [];
  }
}

/** The row patches this set of accepted changes turns into, in write order. */
export function buildPatches(changes, { force = false } = {}) {
  const copyPatch = {};
  const copyBaseline = {};
  const patches = [];
  const guard = (baseline) => (force ? {} : { if_matches: baseline });

  for (const change of changes) {
    if (change.kind === "media") {
      patches.push(
        change.cards
          ? { row_key: "cards", value: change.cards, ...guard(change.current ?? null) }
          : { row_key: "asset", value: change.asset_id, ...guard(change.current ?? null) },
      );
      // The new picture's words, AFTER the image lands. Unguarded on purpose:
      // it's derived metadata that belongs to the image we just wrote, not
      // something the user could have edited out from under us. Ordered after
      // so a refused image write (409) throws before the record follows it.
      if ("overlay" in change) {
        patches.push({ row_key: "overlay", value: change.overlay });
      }
      continue;
    }
    const text = change.proposed;
    if (change.field === "cta") {
      patches.push({ row_key: "cta", value: text, ...guard(change.current ?? "") });
      continue;
    }
    copyBaseline[change.field] = change.current ?? "";
    /**
     * ⚠️ A REGENERATED LEAD REPLACES THAT FIELD'S OTHER WORDINGS, ON PURPOSE.
     * An ad can carry up to five wordings that Meta rotates between, and the
     * editor's own fields carefully preserve them. Here they go, and the
     * difference is what the user can SEE. In the editor the alternates are on
     * screen beside the line being edited. In chat they are not — so keeping
     * four rewrites of the headline the owner just asked Blot to change would
     * serve the old argument to four viewers in five, invisibly. Losing the
     * rotation is the safe failure; serving copy they replaced is not.
     */
    if (change.field === "headline") {
      copyPatch.headlines = text ? [{ text, length: text.length }] : [];
    } else if (change.field === "primary_text") {
      copyPatch.primary_texts = text ? [{ text, length: text.length }] : [];
    } else if (change.field === "description") {
      copyPatch.descriptions = text ? [{ text, length: text.length }] : [];
    }
  }

  if (Object.keys(copyPatch).length > 0) {
    // mergeCopy on the server keeps the slots we don't send, and the baseline
    // names only the slots we do — an untouched description shouldn't block a
    // headline swap.
    patches.unshift({ row_key: "copy", value: copyPatch, ...guard(copyBaseline) });
  }
  return patches;
}

/**
 * The field keys these changes touch, in the vocabulary the editor's
 * `blot:field-regenerated` listeners use — so each affected field shows its
 * updating state while the write is in flight.
 */
export function affectedFieldKeys(changes) {
  return changes.map((c) => (c.kind === "media" ? (c.cards ? "cards" : "asset") : c.field));
}

export async function applyRegeneration({ planId, adIndex, changes, force = false }) {
  for (const patch of buildPatches(changes, { force })) {
    const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.status === 409) {
      const data = await res.json().catch(() => ({}));
      throw new RowChangedError(data?.conflicts);
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error || `Couldn't apply the ${patch.row_key} change (${res.status})`);
    }
  }
}
