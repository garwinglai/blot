"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mutate as globalMutate } from "swr";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { applyRegeneration, affectedFieldKeys, RowChangedError } from "./applyRegeneration";
import ProposalImagePreview from "./ProposalImagePreview";
import { buildRedrawPrompt, buildRedrawLabel } from "./redrawPrompt";

/**
 * AdRegenerationApprovalCard — review a redraft before it touches the ad.
 *
 * Blot regenerates the parts the user asked for and stops. This card shows each
 * one next to what the ad has today, pre-checked, and nothing is written until
 * Approve. Unchecking a part drops it from the write; the rest still lands.
 *
 * Each row also has its own redraft button: liking three of four suggestions and
 * wanting another swing at the fourth shouldn't cost the other three or a whole
 * chat turn. That reruns just that part and swaps the row in place; the new
 * proposal is persisted onto the message so a refetch doesn't rewind it.
 *
 * "Keep mine" ends the card without writing anything. Generated images stay in
 * the asset library either way — they cost credits, so they stay reachable from
 * the Asset picker even when the user passes on them here.
 *
 * Two things keep an old card from doing damage. A newer proposal for the same
 * ad SUPERSEDES this one (derived in computeSupersededRedrafts), so only the
 * latest is a live decision. And every write states the value it was drafted
 * against, so if the user edited the ad in the form meanwhile, the write is
 * refused and they're asked rather than overwritten.
 *
 * Superseding CARRIES, it doesn't discard: the newer card inherits the rows this
 * one still had pending that it doesn't cover itself, so redrawing the picture
 * off a card that also proposed new copy doesn't take the copy with it. Because
 * that inheritance reads persisted rows, the two ways of redrafting are kept
 * from overlapping — see redraftBlocked below.
 */

// Keyed by both the copy field names a change carries and the row keys a
// conflict reports, so one map names everything the card ever has to say.
const FIELD_LABELS = {
  headline: "Headline",
  primary_text: "Primary text",
  description: "Description",
  cta: "Button",
  asset: "Ad image",
  cards: "Carousel images",
};

export default function AdRegenerationApprovalCard({
  pendingAction,
  messageId = null,
  superseded = false,
  // Rows the card this one replaced still had pending, that this one doesn't
  // cover. Derived in computeRedraftSupersession — see the note there.
  inheritedChanges = null,
  appliedStatus = null,
  appliedResult = null,
  onPersistStatus,
  onRefetchMessages,
  messageIdReady = true,
}) {
  const payload = pendingAction?.payload || {};
  const { plan_id: planId, ad_index: adIndex } = payload;
  const { openCanvasModal } = useWorkspace();

  // The card owns its changes locally so a per-row redraft (or a canvas edit on
  // the proposed image) shows immediately, and persists them back to the message
  // so a refetch doesn't rewind what the user just did.
  const [changes, setChanges] = useState(() =>
    Array.isArray(payload.changes) ? payload.changes : [],
  );
  // Everything Blot produced is on by default — the user asked for it. They
  // uncheck what they don't want rather than opting back in to their own
  // request. A row that came back identical to the ad is the exception: there's
  // nothing to apply, so it isn't checkable at all.
  const [accepted, setAccepted] = useState(() =>
    new Set((payload.changes || []).map((c, i) => (c?.unchanged ? null : i)).filter((i) => i != null)),
  );
  // A SET, not one index. Redrafting the headline used to disable every other
  // row, so wanting another swing at two of four parts meant waiting out the
  // first before starting the second. Each row is its own request, so each runs
  // on its own.
  const [redrafting, setRedrafting] = useState(() => new Set());
  // Picture rows that have already been handed to chat. Their button is spent:
  // the turn is running, and a second click would start a second one.
  const [handedOff, setHandedOff] = useState(() => new Set());
  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  // Set when the write was refused because the ad moved under this proposal.
  const [conflicts, setConflicts] = useState(null);

  const isApplied = appliedStatus === "applied";
  const isKept = appliedStatus === "kept_as_is";
  const busy = phase === "applying";
  // Dismissing is a round trip too (persist the status, refetch the thread). It
  // used to run with no feedback at all, which reads as a frozen button.
  const keeping = phase === "keeping";
  const locked = busy || keeping;
  // Approving mid-redraft would write a row that is about to be replaced, so
  // the card's own buttons still wait for every row to settle. The ROWS don't.
  const anyRedrafting = redrafting.size > 0;
  // Once a picture is handed to chat, this card is waiting to be replaced.
  const redrawPending = handedOff.size > 0;

  // Write the card's current content back to the message. Fire-and-report: a
  // failed persist doesn't undo what the user is looking at, it just means a
  // refetch would show the older proposal, so we say so rather than pretend.
  const persistChanges = useCallback(async (next) => {
    if (!messageId || String(messageId).startsWith("temp-")) return;
    try {
      const res = await fetch(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Rebuilt, not spread from the incoming payload: the server keeps the
          // action name and id, and these three fields are the whole payload.
          pending_action_payload: { plan_id: planId, ad_index: adIndex, changes: next },
        }),
      });
      if (!res.ok) throw new Error(`persist failed (${res.status})`);
    } catch (err) {
      console.error("[ad-regeneration] persist payload threw", err);
      setNote("Saved locally, but this card may reset if you reload.");
    }
  }, [messageId, planId, adIndex]);

  // Both in-place edits (a row redraft, a canvas edit on a proposed image) go
  // through here. `next` is computed from the ref, not inside the state updater
  // — updaters have to stay pure, and StrictMode runs them twice.
  const changesRef = useRef(changes);
  changesRef.current = changes;
  const replaceChange = useCallback((index, replacement) => {
    const current = changesRef.current;
    if (!current[index]) return;
    const next = current.map((c, i) => (i === index ? replacement : c));
    // Advanced HERE, not on the next render. Now that two rows can be in flight
    // at once, two responses can land before React re-renders, and the second
    // one reading a pre-first-response ref would drop the first row's result.
    changesRef.current = next;
    setChanges(next);
    // A redrafted row comes back checked: the user asked for it. Unless it came
    // back the same as the ad again, in which case there's still nothing to apply.
    setAccepted((prev) => {
      const set = new Set(prev);
      if (replacement.unchanged) set.delete(index);
      else set.add(index);
      return set;
    });
    persistChanges(next);
  }, [persistChanges]);

  // Absorb what the superseded card was still holding. Redrawing just the image
  // off a card that also proposed a new headline used to collapse the headline
  // with it: generated, never rejected, no longer reachable. Merged into this
  // card's own state and persisted once, so a reload doesn't lose them again and
  // Approve writes the whole set the user was looking at.
  const inheritedKey = (inheritedChanges || []).map(partKey).join("|");
  useEffect(() => {
    if (!inheritedKey || superseded || appliedStatus) return;
    const current = changesRef.current;
    const held = new Set(current.map(partKey));
    const missing = (inheritedChanges || []).filter((c) => !held.has(partKey(c)));
    if (!missing.length) return;
    const next = [...current, ...missing];
    setChanges(next);
    setAccepted((prev) => {
      const set = new Set(prev);
      // Carried rows arrive checked for the same reason this card's own do: the
      // user asked for them and hasn't said otherwise.
      missing.forEach((_, i) => set.add(current.length + i));
      return set;
    });
    persistChanges(next);
    // Keyed on the parts carried, not the array identity, so a re-render with an
    // equivalent list doesn't re-run the merge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inheritedKey, superseded, appliedStatus, persistChanges]);

  // The canvas committed an edit to a proposed image (bind: false, so the ad is
  // untouched). Swap the new asset into that row.
  useEffect(() => {
    if (typeof window === "undefined" || !messageId) return;
    function onEdited(e) {
      const d = e?.detail;
      if (!d || d.messageId !== messageId || !d.assetId || !d.url) return;
      const target = changesRef.current[d.changeIndex];
      if (!target || target.kind !== "media") return;
      replaceChange(d.changeIndex, swapProposedImage(target, d));
    }
    window.addEventListener("blot:proposal-image-edited", onEdited);
    return () => window.removeEventListener("blot:proposal-image-edited", onEdited);
  }, [messageId, replaceChange]);

  const toggle = (i) => {
    setAccepted((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  async function handleRedraft(index) {
    const change = changes[index];
    if (!change || locked || redrafting.has(index) || !planId || adIndex == null) return;

    // A picture is the expensive re-roll and the one worth steering, so it asks
    // in chat instead of firing blind. Sent, not typed into the box: the button
    // means "redraw this", and making the user press Enter on a sentence Blot
    // wrote for them is a step that changes nothing. Blot answers by asking
    // what to keep (ask_redraw_options), so the steering happens there, in their
    // own words, with as much detail as they want.
    //
    // Copy rows keep the direct path. A headline re-roll is instant and cheap
    // and you can judge it at a glance, so routing it through a chat turn would
    // make a one-second action into a conversation.
    if (change.kind === "media") {
      if (handedOff.has(index) || anyRedrafting || typeof window === "undefined") return;
      setError(null);
      setHandedOff((prev) => new Set(prev).add(index));
      // planId scopes the turn to this plan WITHOUT pinning it to a campaign,
      // so Blot resolves the right ad even from an unscoped thread.
      window.dispatchEvent(new CustomEvent("blot:auto-send", {
        detail: {
          planId,
          text: buildRedrawPrompt(change, adIndex),
          // The bubble shows the ask, not the approval clause meant for Blot.
          displayText: buildRedrawLabel(change, adIndex),
        },
      }));
      setNote("Asked Blot to redraw this. It'll check what you want different just below.");
      return;
    }

    if (redrawPending) return;
    setRedrafting((prev) => new Set(prev).add(index));
    setError(null);
    setNote(null);
    try {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}/redraft-part`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ part: change.kind === "media" ? "media" : change.field }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.change) throw new Error(data?.error || `Redraft failed (${res.status})`);
      // A new image lands in the library, so the editor's asset cache is now a
      // version behind whatever this card is showing.
      if (data.change.kind === "media") await globalMutate("assets");
      replaceChange(index, data.change);
    } catch (err) {
      setError(err?.message || "Couldn't redraft that. Try again.");
    } finally {
      setRedrafting((prev) => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  }

  function handleEditProposedImage(index, urlIndex) {
    const change = changes[index];
    if (!change || change.kind !== "media") return;
    const url = (change.proposed_urls || [])[urlIndex];
    if (!url) return;
    openCanvasModal({
      imageUrl: url,
      assetId: change.cards ? change.cards[urlIndex]?.asset_id : change.asset_id,
      proposalEdit: {
        planId,
        adIndex,
        messageId,
        changeIndex: index,
        // Carousel: which card's picture is being edited.
        cardIndex: change.cards ? urlIndex : null,
      },
    });
  }

  async function handleApprove({ force = false } = {}) {
    const keep = changes.filter((_, i) => accepted.has(i));
    if (keep.length === 0 || !planId || adIndex == null || !messageIdReady) return;
    setPhase("applying");
    setError(null);
    setConflicts(null);
    const fields = affectedFieldKeys(keep);
    // Announce the change BEFORE the write so the editor's fields show their
    // updating state for the whole round trip, not just the instant it lands.
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("blot:field-regenerated", { detail: { adIndex, fields } }));
    }
    try {
      await applyRegeneration({ planId, adIndex, changes: keep, force });
      // The new images are already in the library, but the editor's assets cache
      // predates them — refresh it BEFORE the draft lands, or the box points at
      // an id the editor can't resolve into a picture yet.
      if (fields.includes("asset") || fields.includes("cards")) {
        await globalMutate("assets");
      }
      // Then tell the editor to re-read the draft. This card lives in the chat
      // panel and wrote through the API, so the editor's own SWR cache has no
      // idea anything changed until we say so — copy-only approvals included,
      // which is why this fires for every kind of change and not just images.
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("blot:ad-image-updated", { detail: { planId, adIndex } }));
      }
      // The ad is already updated at this point. If recording that on the
      // message fails, say so as a note — reporting it as an error would tell
      // the user nothing was applied when it was.
      try {
        await onPersistStatus?.({
          status: "applied",
          appliedChanges: { ad_index: adIndex, applied: keep.map(labelOf) },
        });
      } catch {
        setNote("Applied to the ad, but this card may still look pending after a reload.");
      }
      onRefetchMessages?.();
      setPhase("done");
    } catch (err) {
      // The ad moved since this was drafted. Nothing was written — ask, don't
      // guess, because both answers are reasonable and only the user knows
      // which edit they meant to keep.
      if (err instanceof RowChangedError) setConflicts(err.conflicts);
      else setError(err?.message || "Couldn't apply that. Try again.");
      setPhase("idle");
    }
  }

  async function handleKeep() {
    if (locked) return;
    setPhase("keeping");
    setError(null);
    try {
      await onPersistStatus?.({ status: "kept_as_is", appliedChanges: null });
    } catch (err) {
      setError(err?.message || "Couldn't dismiss that. Try again.");
    } finally {
      // Back to idle rather than parked in "keeping": on success the status prop
      // arrives a beat later and the card renders its final state anyway, and if
      // the write never lands the button has to be clickable again.
      setPhase("idle");
    }
  }

  if (changes.length === 0) return null;

  const applied = Array.isArray(appliedResult?.applied) ? appliedResult.applied : null;
  const approvableCount = changes.filter((c) => !c.unchanged).length;

  return (
    <div className="mt-3 p-3 rounded-lg border border-slate/15 bg-white">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate/65 mb-2">
        Ad {adIndex + 1} · redraft
        {isApplied ? " · applied" : isKept ? " · kept as is" : ""}
      </p>

      {isApplied ? (
        <p className="text-[12px] text-slate/70">
          {applied?.length ? `Updated ${applied.join(", ").toLowerCase()}.` : "Applied to the ad."}
        </p>
      ) : isKept ? (
        <p className="text-[12px] text-slate/70">
          Nothing changed on the ad. The new images are still in your library.
        </p>
      ) : superseded ? (
        // A newer redraft for this ad replaced it. Left in the transcript as a
        // record, but not a decision any more — its copy was written against a
        // version of the ad that has since moved on.
        <p className="text-[12px] text-slate/60">
          Replaced by a newer redraft for this ad. Scroll down for the live one.
        </p>
      ) : (
        <>
          <div className="space-y-2">
            {changes.map((change, i) => (
              <ChangeRow
                key={`${labelOf(change)}-${i}`}
                change={change}
                checked={accepted.has(i)}
                disabled={locked || redrafting.has(i)}
                redrafting={redrafting.has(i)}
                // Two orderings, one hole. The new card inherits this card's
                // rows as they are PERSISTED, so a redraft still in flight when
                // that card lands is lost: this card collapses, the response
                // arrives against no rows, and the new card carries the version
                // from before. Rather than race it, the two are kept apart.
                // Handing a picture to chat waits for rows to settle, and once
                // it's handed over this card starts no new work. Nothing is
                // lost either way: the copy rows carry over, and they can be
                // redrafted on the card that replaces this one.
                redraftBlocked={change.kind === "media" ? anyRedrafting : redrawPending}
                spent={handedOff.has(i)}
                onToggle={() => toggle(i)}
                onRedraft={() => handleRedraft(i)}
                onEditImage={(urlIndex) => handleEditProposedImage(i, urlIndex)}
              />
            ))}
          </div>
          {conflicts ? (
            <ConflictPrompt
              conflicts={conflicts}
              applying={busy}
              keeping={keeping}
              locked={locked}
              onOverwrite={() => handleApprove({ force: true })}
              onKeep={() => { setConflicts(null); handleKeep(); }}
            />
          ) : (
            <div className="mt-3 flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleApprove()}
                disabled={locked || anyRedrafting || accepted.size === 0 || !messageIdReady}
              >
                {/* Counted against the rows that CAN be applied — an unchanged row
                    isn't a choice the user declined, so it shouldn't drag the
                    denominator down and read like something went wrong. */}
                {busy ? "Applying…" : `Approve ${accepted.size} of ${approvableCount}`}
              </Button>
              <Button size="sm" variant="ghost" onClick={handleKeep} disabled={locked || anyRedrafting}>
                {keeping ? "Dismissing…" : "Don't change"}
              </Button>
            </div>
          )}
        </>
      )}
      {note && <p className="mt-2 text-[11px] text-slate/65">{note}</p>}
      {error && <p className="mt-2 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}

/**
 * The ad moved while this proposal sat open — the user edited the field in the
 * form, or approved another card. Nothing was written. Both answers are
 * legitimate, so state plainly what moved and let them pick; guessing here is
 * how work gets lost.
 */
function ConflictPrompt({ conflicts, applying, keeping, locked, onOverwrite, onKeep }) {
  const names = conflicts.map((c) => (FIELD_LABELS[c.field] || c.field).toLowerCase());
  return (
    <div className="mt-3 p-2.5 rounded-md border border-apricot/40 bg-apricot/[0.06]">
      <p className="text-[12px] text-ink">
        The {joinHuman(names)} on this ad changed since this was drafted, so nothing was applied.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <Button size="sm" onClick={onOverwrite} disabled={locked}>
          {applying ? "Applying…" : "Use the redraft anyway"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onKeep} disabled={locked}>
          {keeping ? "Dismissing…" : "Keep what's on the ad"}
        </Button>
      </div>
    </div>
  );
}

function joinHuman(words) {
  if (words.length <= 1) return words[0] || "";
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

/** The new image replaces the proposal's picture; the ad stays untouched. */
function swapProposedImage(change, { assetId, url, cardIndex }) {
  if (change.cards && Number.isInteger(cardIndex)) {
    return {
      ...change,
      cards: change.cards.map((c, i) => (i === cardIndex ? { ...c, asset_id: assetId } : c)),
      proposed_urls: (change.proposed_urls || []).map((u, i) => (i === cardIndex ? url : u)),
    };
  }
  return { ...change, asset_id: assetId, proposed_urls: [url] };
}

/** What a row is about, so the same part is never held twice. */
function partKey(change) {
  return change?.kind === "media" ? "media" : `copy:${change?.field}`;
}

function labelOf(change) {
  return change.kind === "media" ? (change.label || "Ad image") : (FIELD_LABELS[change.field] || change.field);
}

// Why a row has nothing to approve. Two different problems, so two different
// sentences — "write it again" and "it didn't come back" aren't the same news.
const UNCHANGED_NOTES = {
  same_as_current: "Came back the same as what's on the ad. Redraft for a different take.",
  not_generated: "This one didn't come back. Redraft to try again.",
};

/**
 * One reviewable part: checkbox + label on the left, a redraft button on the
 * right, then old and new. Text shows the two versions stacked (old struck
 * through); pictures get the bigger side-by-side treatment.
 *
 * A row that came back identical to the ad still shows — the user ticked it, so
 * it owes them an answer — but it carries no checkbox, because there is nothing
 * to apply. Its redraft button is the whole point of it being here.
 */
function ChangeRow({ change, checked, disabled, redrafting, spent, redraftBlocked, onToggle, onRedraft, onEditImage }) {
  const unchanged = Boolean(change.unchanged);
  const Wrapper = unchanged ? "div" : "label";
  return (
    <Wrapper
      className={`flex gap-2.5 p-2 rounded-md border transition-colors ${
        // A row that's working reads as the loudest thing on the card. It used
        // to say "Drafting another take…" in the same grey as everything else,
        // which on a four-row card is easy to miss entirely — and a redraft can
        // run for a while, so "did that button do anything?" is the wrong
        // question to leave someone holding.
        redrafting
          ? "border-plum/50 bg-plum/[0.07]"
          : unchanged
            ? "border-slate/15 border-dashed"
            : `cursor-pointer ${checked ? "border-plum/30 bg-plum/[0.04]" : "border-slate/15 hover:bg-slate/5"}`
      }`}
    >
      {unchanged ? (
        <span className="mt-0.5 w-4 h-4 shrink-0" aria-hidden="true" />
      ) : (
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          className="mt-0.5 w-4 h-4 shrink-0 rounded border-slate/30 text-plum focus:ring-plum/30 cursor-pointer"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2 mb-1">
          <p className={`text-[11px] font-semibold ${unchanged ? "text-slate/60" : "text-ink"}`}>
            {labelOf(change)}
          </p>
          <RedraftButton
            onClick={onRedraft}
            disabled={disabled}
            spinning={redrafting}
            toChat={change.kind === "media"}
            spent={spent}
            blocked={redraftBlocked}
          />
        </div>
        {redrafting ? (
          <div className="space-y-1 text-[12px]">
            <p className="flex items-center gap-1.5 text-ink font-medium">
              <ArrowPathIcon className="w-3.5 h-3.5 shrink-0 animate-spin text-plum" aria-hidden="true" />
              Redrafting the {labelOf(change).toLowerCase()}…
            </p>
            {/* What's being replaced stays on screen, so the row keeps its
                height and the card doesn't jump under the cursor. Copy only:
                a media row's `current` is asset ids, not something to read. */}
            {change.kind !== "media" && (
              <p className="text-slate/50 break-words">{change.current || "(empty)"}</p>
            )}
          </div>
        ) : unchanged ? (
          <div className="space-y-1 text-[12px]">
            <p className="text-slate/60 break-words">{change.current || "(empty)"}</p>
            <p className="text-[11px] text-slate/50">
              {UNCHANGED_NOTES[change.reason] || UNCHANGED_NOTES.same_as_current}
            </p>
          </div>
        ) : change.kind === "media" ? (
          <ProposalImagePreview change={change} onEditCard={onEditImage} disabled={disabled} />
        ) : (
          <div className="space-y-1 text-[12px]">
            <p className="text-slate/50 line-through break-words">{change.current || "(empty)"}</p>
            <p className="text-ink break-words">{change.proposed}</p>
          </div>
        )}
      </div>
    </Wrapper>
  );
}

/**
  * Rerun just this part. A button inside a label, so the click stops here.
  *
  * `toChat` rows don't rerun on click, they hand the ask to the composer — so
  * the label has to say that, or the picture appearing to do nothing reads as a
  * broken button.
  */
function RedraftButton({ onClick, disabled, spinning, toChat = false, spent = false, blocked = false }) {
  const label = spent
    ? "Already asked. Blot is on it in the chat below"
    : blocked
      ? toChat
        ? "Finishing the other redraft first"
        : "Redraw in progress. You can redraft this on the new card"
      : toChat
        ? "Redraw this in chat"
        : "Redraft just this part";
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick?.();
      }}
      disabled={disabled || spent || blocked}
      title={label}
      aria-label={label}
      className="shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full border border-slate/25 text-slate hover:text-plum hover:border-plum/40 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <ArrowPathIcon className={`w-3.5 h-3.5 ${spinning ? "animate-spin" : ""}`} />
    </button>
  );
}
