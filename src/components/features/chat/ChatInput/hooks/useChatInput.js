"use client";

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { useMentions } from "./useMentions";
import { useModelPreferences } from "./useModelPreferences";
import useChatInputDrop from "./useChatInputDrop";
import { resolveMentionsFromText, scanMentions } from "../utils/resolveMentions";
import { buildProductImages } from "../buildProductImages";

/**
 * Replace #oldName with #newName in text, as whole mention tokens only.
 */
function replaceAssetMention(text, oldName, newName) {
  if (!oldName || oldName === newName) return text;
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`#${escaped}(?=\\s|$)`, "g"), `#${newName}`);
}

/** Whether `token` (e.g. "#snow") appears in `text` as a whole mention token. */
function tokenInText(text, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}(?=\\s|$)`).test(text);
}

/**
 * SessionStorage key for the per-conversation typed-but-unsent draft.
 * Includes "new" as a fallback for the not-yet-created conversation case so a
 * draft typed at the IdleView survives a tab focus loss.
 */
const draftKeyFor = (id) => `blot:draft:${id || "new"}`;

/**
 * Serialize a draft for storage. The image row belongs to a specific chat, so
 * images are persisted only under a real conversation id — the conversation-less
 * "new" bucket carries typed text only (a draft survives focus loss) and never
 * images, which would otherwise leak into every fresh new chat.
 */
const serializeDraft = (id, text, draftImages) =>
  JSON.stringify({
    text,
    draftImages: id
      ? draftImages.map((i) => ({
          id: i.id, url: i.url, name: i.name,
          productId: i.productId, productTitle: i.productTitle,
          fromMention: i.fromMention,
          // Reference-only drops (a competitor ad from Research) have no library
          // row. Both flags must survive a reload or the restored draft would
          // submit its synthetic id as a real asset id.
          isReference: i.isReference, researchId: i.researchId,
        }))
      : [],
  });

/** Whether a draft holds anything worth persisting for the given id. */
const draftHasContent = (id, text, draftImages) =>
  id ? (!!text || draftImages.length > 0) : !!text;

/**
 * Module-scoped baton for carrying the idle-view image row into the brand-new
 * conversation a send creates. The idle ChatInput unmounts the instant a send
 * flips the panel to the active view, so its working set can't reach the new
 * conversation's instance through React state. The idle instance stashes the
 * set here at submit; the first instance that settles on a real conversation id
 * afterward claims it (once) so the row persists into the chat it was used in.
 */
let pendingWorkingSetCarryover = null;

/**
 * Module-scoped baton for restoring the just-sent text when a send bounces for
 * lack of credits. Must be module-scoped, NOT a per-instance ref: sending from a
 * NEW chat creates a conversation and remounts ChatInput (idle → active) BEFORE
 * the 402 fires, so the instance that stashed the text is gone by the time the
 * out-of-credits event lands. A module baton survives that remount so whichever
 * instance is mounted when the event fires can put the words back. Set at submit,
 * consumed on restore, cleared when the user types.
 */
let pendingCreditRestore = null;

export default function useChatInput({
  conversationId = null,
  onSubmit,
  assets,
  products,
  disabled,
  prefillText,
  onPrefillConsumed,
  onUploadFile,
  onAddNew,
  // A competitor ad the owner clicked, handed down from ChatInput's workspace
  // context. Taken as a prop rather than read here so this hook stays usable
  // outside the workspace provider (the landing page composer).
  adToCopy = null,
  clearAdToCopy = null,
  // True while Blot is mid-reply. Enter does NOT submit during a stream (the
  // user must stop first), and Esc stops the in-flight reply.
  isLoading = false,
  onStop = null,
}) {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Per-category model choice (chat / image / video), remembered across sessions
  // and defaulting to Auto. When a category is on Auto the request carries "auto"
  // and the SERVER resolves the best model for the turn; otherwise it carries the
  // pinned id. See useModelPreferences for the unset/auto/pinned tri-state.
  const modelPrefs = useModelPreferences();
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchModalType, setSearchModalType] = useState(null);
  const [dropdownLeft, setDropdownLeft] = useState(0);
  const [draftImages, setDraftImages] = useState([]);
  // Selection over the persistent image row. activeImageIds is the set of
  // selected images; multiSelectOrder records pick order for the numbered
  // badges. The working set outlives each message, so selection lives here
  // (alongside draftImages) and is what handleSubmit attaches as the reference.
  const [activeImageIds, setActiveImageIds] = useState(() => new Set());
  const [multiSelectOrder, setMultiSelectOrder] = useState([]);
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const pendingCursorRef = useRef(null);
  const insertedAssetMentionsRef = useRef(new Map());

  // Draft persistence refs. activeIdRef tracks which conversation the current
  // value+draftImages belong to so the debounced writer writes to the right
  // key even mid-switch. writeTimerRef holds the pending debounce timeout.
  const activeIdRef = useRef(conversationId);
  const writeTimerRef = useRef(null);
  const skipNextWriteRef = useRef(false);

  const {
    trigger,
    options,
    hasMore,
    highlightedIndex,
    setHighlightedIndex,
    selectedMentions,
    handleInputChange,
    handleKeyDown: mentionKeyDown,
    resetMentions,
    pruneMentionsFromText,
  } = useMentions({ assets, products });

  // Drop the given ids from the working row and selection. Used by cmd/alt-
  // clicking an already-picked item in the picker modal to deselect it.
  const removeImages = useCallback((ids) => {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (list.length === 0) return;
    const idSet = new Set(list);
    setDraftImages((prev) => {
      const next = prev.filter((i) => !idSet.has(i.id));
      return next.length === prev.length ? prev : next;
    });
    setActiveImageIds((prev) => {
      const next = new Set(prev);
      list.forEach((id) => next.delete(id));
      return next.size === prev.size ? prev : next;
    });
    setMultiSelectOrder((prev) => {
      const next = prev.filter((id) => !idSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, []);

  // Insert an @ProductTitle mention token at the cursor (or append). Products
  // are represented as inline mention tokens, NOT thumbnails — ChatImageRow is
  // assets-only, and the server resolves the product's image from the mention
  // for the image tools. The token is the reference + grounding.
  const insertProductMention = useCallback((title) => {
    if (!title) return;
    const token = `@${title}`;
    const el = inputRef.current;
    const cursor = el?.selectionStart ?? value.length;
    const before = value.slice(0, cursor);
    const after = value.slice(cursor);
    if (tokenInText(value, token)) return; // already mentioned — don't duplicate
    const needsLead = before.length > 0 && !/\s$/.test(before);
    const needsTrail = after.length === 0 || !/^\s/.test(after);
    const insertion = `${needsLead ? " " : ""}${token}${needsTrail ? " " : ""}`;
    const next = `${before}${insertion}${after}`;
    const newCursor = before.length + insertion.length;
    setValue(next);
    pendingCursorRef.current = newCursor;
    handleInputChange(next, newCursor);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [value, handleInputChange]);

  // Insert a #assetName mention token at the cursor (or append). Mirrors
  // insertProductMention: the token keeps the asset's name visible in the
  // message, and the image row derives its highlight from the token's presence
  // (tag or click a thumbnail → token appears → thumbnail highlights; delete the
  // token → thumbnail unhighlights). Skips if the token is already present.
  const insertAssetMention = useCallback((name) => {
    if (!name) return;
    const token = `#${name}`;
    if (tokenInText(value, token)) return; // already tagged — don't duplicate
    const el = inputRef.current;
    const cursor = el?.selectionStart ?? value.length;
    const before = value.slice(0, cursor);
    const after = value.slice(cursor);
    const needsLead = before.length > 0 && !/\s$/.test(before);
    const needsTrail = after.length === 0 || !/^\s/.test(after);
    const insertion = `${needsLead ? " " : ""}${token}${needsTrail ? " " : ""}`;
    const next = `${before}${insertion}${after}`;
    const newCursor = before.length + insertion.length;
    setValue(next);
    pendingCursorRef.current = newCursor;
    handleInputChange(next, newCursor);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [value, handleInputChange]);

  // Remove a #assetName token from the message (whole-token match). Used when
  // the user unhighlights a thumbnail — the reference name disappears from chat.
  const removeAssetMention = useCallback((name) => {
    if (!name) return;
    const escaped = `#${name}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const next = value
      .replace(new RegExp(`\\s*${escaped}(?=\\s|$)`, "g"), " ")
      .replace(/[ \t]{2,}/g, " ")
      .trimEnd();
    if (next === value) return;
    setValue(next);
    pendingCursorRef.current = next.length;
    handleInputChange(next, next.length);
  }, [value, handleInputChange]);

  /**
   * Competitor-ad stores still in flight, rowId → Promise<url|null>.
   *
   * ⚠️ SUBMIT WAITS ON THESE, THE PERSON DOES NOT. Attaching an ad now paints
   * instantly and stores in the background, so a fast sender could otherwise
   * transmit a Meta CDN url — signed, expiring, and about to be fetched by an
   * image model hours later. In practice nothing ever waits: picking a product
   * takes longer than the store.
   */
  const pendingReferences = useRef(new Map());
  const onReferencePending = useCallback((rowId, promise) => {
    pendingReferences.current.set(rowId, promise);
  }, []);
  const onReferenceSettled = useCallback((rowId) => {
    pendingReferences.current.delete(rowId);
  }, []);

  const {
    isDragOver, isUploadingDrop, uploadKind,
    handleDragOver, handleDragLeave, handleDrop, attachResearchReference,
  } = useChatInputDrop({
    inputRef,
    draftImages,
    setDraftImages,
    onUploadFile,
    onInsertAssetMention: insertAssetMention,
    onInsertProductMention: insertProductMention,
    onReferencePending,
    onReferenceSettled,
  });

  // Derive the image row's highlight from the message text. An asset thumbnail
  // is highlighted (and sent as a reference) exactly when its `#name` token is
  // present in the composer — the token IS the highlight. This makes both
  // directions flow through one source of truth (the text): tagging via `#`,
  // clicking a thumbnail, or dropping an image inserts the token → the thumbnail
  // highlights; deleting the token (or sending, which clears the text) drops the
  // highlight. Order follows the tokens' order in the text so the numbered
  // badges stay stable. Thumbnails themselves persist as a working set — only
  // the row's X removes them. Products are `@` tokens resolved at submit and
  // never appear here. Matching runs against the row (draftImages) so freshly
  // uploaded/dropped images resolve even before the assets catalog refreshes.
  useEffect(() => {
    const rowAssets = draftImages.filter(
      (i) => !i.productId && !i.productTitle && i.name,
    );
    const orderedIds = [];
    for (const seg of scanMentions(value, { assets: rowAssets, products })) {
      if (
        seg.kind === "mention" &&
        seg.resolved &&
        seg.type === "asset" &&
        !orderedIds.includes(seg.id)
      ) {
        orderedIds.push(seg.id);
      }
    }
    setActiveImageIds((prev) => {
      const next = new Set(orderedIds);
      if (next.size === prev.size && orderedIds.every((id) => prev.has(id))) return prev;
      return next;
    });
    setMultiSelectOrder((prev) =>
      prev.length === orderedIds.length && prev.every((id, i) => id === orderedIds[i])
        ? prev
        : orderedIds,
    );

    /**
     * ⚠️ REVERSE SYNC: A THUMBNAIL TIED TO A TOKEN LEAVES WITH IT. This is the
     * other half of the flag the submit path has always cleared — `fromMention`
     * marks an image that the TEXT owns, and until now nothing ever set it or
     * read it, so the composer kept ads whose token the owner had deleted. The
     * failure was silent and one-directional: the ad stopped being highlighted,
     * looked inert, and was still in the row for the next send to pick up.
     *
     * ⚠️ IT IS SCOPED BY THE FLAG, NOT BY isReference, DELIBERATELY. An image the
     * owner uploaded or pulled from their library is a working set — the row's X
     * removes it and nothing else does, which is a documented rule above and not
     * one to break for this. Only what the copy flow put here carries the flag.
     *
     * ⚠️ AND SUBMIT IS SAFE BECAUSE IT CLEARS THE FLAG IN THE SAME BATCH AS
     * setValue(""). Sending empties the text, so without that clear this would
     * read "every token is gone" and bin the reference the message was about.
     * The two must stay batched; see the send path.
     */
    setDraftImages((prev) => {
      const next = prev.filter((i) => !i.fromMention || orderedIds.includes(i.id));
      if (next.length === prev.length) return prev;
      // Nothing is waiting on an upload for an ad that is no longer in the row.
      for (const img of prev) {
        if (!next.includes(img)) pendingReferences.current.delete(img.id);
      }
      return next;
    });
  }, [value, draftImages, products]);

  // Prune selectedMentions on every text change. Without this, deleting an
  // @-mention from the input leaves a stale id in state, so submit sends the
  // wrong product (the one originally picked, not the one currently in text).
  useEffect(() => {
    pruneMentionsFromText(value);
  }, [value, pruneMentionsFromText]);

  // ── Per-conversation draft persistence ─────────────────────────────────
  // ChatInput is NOT remounted on conversation switch (PersistentChatPanel
  // doesn't re-key it), so this effect handles the swap: flush the previous
  // id's pending write, clear local state, then load the new id's draft.
  // Runs once on mount too (initial conversationId may be null or a real id).
  useEffect(() => {
    // Flush any debounced write for the previous id BEFORE switching.
    if (writeTimerRef.current !== null) {
      clearTimeout(writeTimerRef.current);
      writeTimerRef.current = null;
      // Synchronously persist whatever was in flight so it lands under the
      // OLD key, not the NEW one.
      const prevId = activeIdRef.current;
      try {
        if (draftHasContent(prevId, value, draftImages)) {
          sessionStorage.setItem(draftKeyFor(prevId), serializeDraft(prevId, value, draftImages));
        } else {
          sessionStorage.removeItem(draftKeyFor(prevId));
        }
      } catch {}
    }

    activeIdRef.current = conversationId;

    // Restore (or clear) for the new id. Mark skipNextWrite so the immediate
    // re-render from setValue/setDraftImages doesn't echo the same payload
    // back to sessionStorage as a no-op write.
    let restoredText = "";
    let restoredImages = [];
    try {
      const raw = sessionStorage.getItem(draftKeyFor(conversationId));
      if (raw) {
        const parsed = JSON.parse(raw);
        restoredText = typeof parsed?.text === "string" ? parsed.text : "";
        // Images only belong to a real chat — the "new" bucket stays imageless
        // so a fresh chat never inherits a prior idle session's row.
        restoredImages = conversationId && Array.isArray(parsed?.draftImages) ? parsed.draftImages : [];
      }
    } catch {}

    // Claim a working set handed off from the idle composer: the user selected
    // images there and sent, which created THIS conversation. The idle instance
    // unmounted before it could pass the row through React, so it stashed the
    // set in the module-scoped baton. The first real conversation id reached
    // after that send is the new conversation — adopt the row (once) so it
    // carries over and stays until the user removes it. Guarded on a real id so
    // a transient null-mount or an unrelated conversation switch never claims it.
    let adoptedSelection = null;
    if (conversationId && pendingWorkingSetCarryover) {
      const carry = pendingWorkingSetCarryover;
      pendingWorkingSetCarryover = null;
      restoredImages = carry.draftImages;
      adoptedSelection = {
        activeImageIds: new Set(carry.activeImageIds),
        multiSelectOrder: carry.multiSelectOrder,
      };
      // Persist under the new id immediately so a reload or focus loss keeps the
      // row — the debounced writer would otherwise skip the next (echo) cycle.
      try {
        sessionStorage.setItem(draftKeyFor(conversationId), serializeDraft(conversationId, restoredText, restoredImages));
      } catch {}
    }

    skipNextWriteRef.current = true;
    setValue(restoredText);
    setDraftImages(restoredImages);
    // Selection is derived from the restored text by the highlight effect (a
    // thumbnail lights up when its `#name` token is in the message), so a fresh
    // conversation starts with nothing highlighted and a restored draft re-lights
    // whatever tokens it saved. Seed the adopted carryover's selection anyway so
    // there's no flash before that effect runs on the next tick.
    setActiveImageIds(adoptedSelection ? adoptedSelection.activeImageIds : new Set());
    setMultiSelectOrder(adoptedSelection ? adoptedSelection.multiSelectOrder : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Debounced write — fires 200ms after the user stops typing.
  useEffect(() => {
    if (skipNextWriteRef.current) {
      skipNextWriteRef.current = false;
      return;
    }
    if (writeTimerRef.current !== null) clearTimeout(writeTimerRef.current);
    const idAtSchedule = activeIdRef.current;
    writeTimerRef.current = setTimeout(() => {
      writeTimerRef.current = null;
      try {
        if (draftHasContent(idAtSchedule, value, draftImages)) {
          sessionStorage.setItem(draftKeyFor(idAtSchedule), serializeDraft(idAtSchedule, value, draftImages));
        } else {
          sessionStorage.removeItem(draftKeyFor(idAtSchedule));
        }
      } catch {}
    }, 200);
    return () => {
      // Don't cancel the pending write here — the next render will reschedule
      // if value/draftImages changed. Cancellation lives in the conversation
      // switch effect to ensure the old id's data isn't lost.
    };
  }, [value, draftImages]);

  // Unmount-only cleanup. The switch effect cancels the pending write when the
  // SAME ChatInput swaps conversations, but the panel renders two separate
  // instances — one at the idle view (conversationId=null → the shared "new"
  // bucket) and one once a conversation is active. On the idle→active swap the
  // idle instance unmounts with no switch effect to fire, so a pending timer
  // would survive and re-write the working set into "blot:draft:new" ~200ms
  // later, leaking those images into the next new chat. Cancel it here.
  useEffect(() => {
    return () => {
      if (writeTimerRef.current !== null) {
        clearTimeout(writeTimerRef.current);
        writeTimerRef.current = null;
      }
    };
  }, []);

  // Prefill always wins over the restored draft for the same tick. Declared
  // after the restore effect so React fires it second in mount order.
  useEffect(() => {
    if (prefillText) {
      setValue(prefillText);
      onPrefillConsumed?.();
      inputRef.current?.focus();
      handleInputChange(prefillText, prefillText.length);
    }
  }, [prefillText, onPrefillConsumed, handleInputChange]);

  /**
   * A competitor ad clicked in the Research panel: attach it and write the ask.
   *
   * ⚠️ THE `@` IS THE LAST CHARACTER, AND THAT IS THE ENTIRE TRICK. handleInputChange
   * runs parseInput at the caret, which finds a trigger only when nothing but the
   * query follows it — so a prompt ending in a bare `@` opens the product picker
   * with no query, and the owner's next click names the product. Anything after
   * it, even a space, closes the dropdown before they see it.
   *
   * ⚠️ THE `#token` HAS TO BE IN THE TEXT OR THE AD IS NOT SENT. The row's token
   * IS the selection — activeImageIds is derived from the text — so an attached
   * image with no token in the composer is a thumbnail that rides along and
   * reaches the model as nothing. That is why the attach is told NOT to insert
   * its own mention: it would land before this text replaced it.
   *
   * ⚠️ AND THE TEXT IS WRITTEN AFTER THE UPLOAD, NOT BEFORE. The token's name is
   * only known once the file is stored (it is derived from the brand and
   * de-duplicated against the row), so writing the prompt first would hard-code a
   * token nothing resolves.
   */
  const clearAdToCopyRef = useRef(clearAdToCopy);
  clearAdToCopyRef.current = clearAdToCopy;
  useEffect(() => {
    if (!adToCopy?.sourceUrl && !adToCopy?.fetchUrl) return;
    // Consumed immediately: the value is one-shot, and leaving it set would
    // re-run this on the next render of either composer.
    clearAdToCopyRef.current?.();
    /**
     * ⚠️ `replace` IS TRUE FOR THE CLICK AND FALSE FOR THE DRAG, and the two
     * really are different intents. A click REWRITES the whole prompt — "copy
     * this one" — so a second click means instead, not as well, and the ad it
     * replaced would otherwise sit in the row as a thumbnail no token points at.
     * A drag APPENDS to whatever is already written, so two dragged ads are two
     * references the owner deliberately gathered.
     */
    const name = attachResearchReference(adToCopy, { insertMention: false, replace: true });
    if (!name) return;
    /**
     * ⚠️ IT IS WRITTEN IN replicate_ad's OWN VOCABULARY, BECAUSE THAT TOOL IS THE
     * ONLY THING THAT CAN ANSWER IT. Its description is built around "replicate
     * this ad with my product" and it lists the phrases that settle `fidelity`
     * without asking — "same layout" is one of them. The old template wording,
     * "Use the layout of this template", used neither: "template" is a word the
     * tool has never heard, and "use the layout" is not one of its exact-fidelity
     * triggers, so Blot spent a turn confirming what the owner already said.
     *
     * ⚠️ "MY OWN PRODUCT AND BRANDING" IS WHAT KEEPS SOMEBODY ELSE'S BRAND OUT,
     * and it is why the two sources now say the same thing. A template's image is
     * an invented business and a competitor's is a real one, which used to be
     * worth two different asks — but naming the substitution outright covers both
     * cases better than hinting at it did either, and the tool strips the
     * reference's logo and brand name in both fidelities regardless.
     *
     * ⚠️ THE TWO INVARIANTS SURVIVE: the `#token` is in the text, and the `@` is
     * the last character (parseInput only opens the product picker when nothing
     * follows the trigger).
     */
    const text = `Replicate this ad #${name} with my own product and branding, same layout @`;
    setValue(text);
    handleInputChange(text, text.length);
    inputRef.current?.focus();
    // The caret has to actually BE at the end, or the dropdown opens and the
    // first keystroke lands somewhere else in the prompt.
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange?.(text.length, text.length);
    });
  }, [adToCopy, attachResearchReference, handleInputChange]);

  // Auto-focus textarea on mount
  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  // Update #mentions in input when assets are renamed
  useEffect(() => {
    if (!assets?.length) return;
    const assetById = Object.fromEntries(assets.map((a) => [a.id, a]));
    const toReplace = [];
    for (const [assetId, insertedName] of insertedAssetMentionsRef.current) {
      const asset = assetById[assetId];
      if (asset && asset.name !== insertedName) {
        toReplace.push({ insertedName, newName: asset.name });
        insertedAssetMentionsRef.current.set(assetId, asset.name);
      }
    }
    if (toReplace.length > 0) {
      setValue((prev) => toReplace.reduce((t, { insertedName, newName }) => replaceAssetMention(t, insertedName, newName), prev));
    }
  }, [assets]);

  // Fallback only. The real cap is the textarea's own `max-h-*` class (it
  // differs between compact and full), read off computed style below so the
  // JS number can never drift from the CSS one and leave the box ending
  // mid-line with the last row of text sliced in half.
  const MAX_TEXTAREA_HEIGHT = 112;

  const resizeTextarea = useCallback(() => {
    const ta = inputRef.current;
    if (!ta) return;
    // Collapsing to "auto" to measure momentarily shrinks the box, which makes
    // the browser clamp scrollTop to the smaller scroll range. Restoring the
    // height afterwards does NOT restore that scroll position, so a full
    // composer would snap back to the top on every keystroke and the caret
    // would vanish below the fold. Snapshot it and put it back.
    const prevScrollTop = ta.scrollTop;
    const cssMax = parseFloat(getComputedStyle(ta).maxHeight);
    const max = Number.isFinite(cssMax) ? cssMax : MAX_TEXTAREA_HEIGHT;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, max) + "px";
    // Typing at the end of a capped composer (shift-enter onto a new line, or
    // wrapping past the last row) must follow the caret down. Anywhere else,
    // the browser already scrolled the caret into view before this ran.
    ta.scrollTop =
      ta.selectionStart === ta.value.length && ta.selectionEnd === ta.value.length
        ? ta.scrollHeight
        : prevScrollTop;
  }, []);

  // useLayoutEffect runs synchronously after DOM mutations, before paint, so
  // the textarea is never visible at a stale inline height. This matters after
  // Fast Refresh / HMR, where the DOM node persists with the prior session's
  // style.height — useEffect + rAF would let the user see that stale height
  // for several frames before correcting it.
  useLayoutEffect(() => {
    resizeTextarea();
  }, [value, resizeTextarea]);

  useEffect(() => {
    if (pendingCursorRef.current !== null && inputRef.current) {
      const basePos = pendingCursorRef.current;
      pendingCursorRef.current = null;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const el = inputRef.current;
          if (!el) return;
          const pos = Math.min(basePos, el.value?.length ?? 0);
          el.setSelectionRange(pos, pos);
        });
      });
    }
  }, [value]);

  useEffect(() => {
    if (trigger && options.length > 0) {
      requestAnimationFrame(() => {
        const triggerSpan = document.querySelector(".mention-trigger-char");
        const inputContainer = containerRef.current?.querySelector(".input-wrapper");
        if (triggerSpan && inputContainer) {
          const leftOffset = triggerSpan.getBoundingClientRect().left - inputContainer.getBoundingClientRect().left;
          setDropdownLeft(Math.min(Math.max(0, leftOffset), inputContainer.getBoundingClientRect().width - 192 - 1));
        }
      });
    }
  }, [trigger, value, options.length]);

  const handleSubmit = useCallback(async () => {
    // Never submit while Blot is still replying. The user stops the stream first
    // (Stop button or Esc), then sends — no queuing, no concurrent turns.
    if ((!value.trim() && draftImages.length === 0) || disabled || isLoading) return;

    /**
     * ⚠️ A COMPETITOR AD MID-STORE HOLDS A URL THE MODEL CANNOT USE LATER. The
     * attach paints from Meta's CDN so the click feels instant; that url is
     * signed and expires in days, and a reference is re-fetched whenever the
     * conversation is replayed. Waiting here moves the cost to the one moment it
     * cannot be seen — after the message is written — and in practice resolves
     * long before, because picking a product takes longer than the store.
     */
    let storedUrls = null;
    if (pendingReferences.current.size > 0) {
      const entries = [...pendingReferences.current.entries()];
      const settled = await Promise.all(entries.map(([, p]) => p));
      storedUrls = new Map(entries.map(([id], i) => [id, settled[i]]));
    }

    const messageContent = value.trim() || (draftImages.length > 0 ? "Here are my product images." : "");
    // Stash the text so the out-of-credits handler can restore it. We send
    // optimistically (instant user bubble + thinking dots upstream) rather than
    // gating first, so the composer clears now and the credit check happens on the
    // server; if it bounces, the blot:out-of-credits listener puts this text back.
    // Module-scoped so it survives the new-chat remount (idle → active).
    pendingCreditRestore = messageContent;

    // The reference image(s) for this send — the active selection over the
    // working set, in pick order. The working set itself stays put so the user
    // keeps seeing what they're iterating on; it's cleared per-image via the
    // row's X button.
    const picked = multiSelectOrder.length > 0
      ? multiSelectOrder.map((id) => draftImages.find((i) => i.id === id)).filter(Boolean)
      : draftImages.filter((i) => activeImageIds.has(i.id));

    // Swap in the durable url for anything that finished storing during the wait
    // above — `draftImages` in this closure predates it. A store that FAILED
    // resolves null, and that reference is dropped rather than sent broken.
    const selected = storedUrls
      ? picked
        .map((img) => (storedUrls.has(img.id) ? { ...img, url: storedUrls.get(img.id) } : img))
        .filter((img) => !!img.url)
      : picked;

    // Resolve mentions from the *final* text, not from accumulated state.
    // State can hold ids the user already deleted from the text (@A → delete →
    // @B leaves both in state). Text is the ground truth — only ids whose
    // `@<title>` / `#<name>` token is actually present in the submitted
    // message survive. Dropped assets/products no longer write a token into the
    // text (their thumbnail in the row is the reference), so also fold in the
    // catalog ids of the attached images to keep product/asset grounding.
    const textMentions = resolveMentionsFromText(messageContent, { products, assets });
    const productIds = new Set(textMentions.products);
    const assetIds = new Set(textMentions.assets);
    for (const img of selected) {
      if (img.productId || img.productTitle) {
        // Matched on `dbId` only: an attached image carries the row UUID (ProductRow writes it),
        // and `x.id` here is the SHOPIFY id, so including it could match the wrong product.
        const p = products?.find((x) => x.title === img.productTitle || x.dbId === img.productId);
        if (p?.dbId) productIds.add(p.dbId);
      } else if (assets?.some((a) => a.id === img.id)) {
        assetIds.add(img.id);
      }
    }
    const resolvedMentions = { products: Array.from(productIds), assets: Array.from(assetIds) };

    // Clear the persisted draft for THIS conversation. Cancel any pending
    // debounced write first so it doesn't resurrect the just-sent draft.
    if (writeTimerRef.current !== null) {
      clearTimeout(writeTimerRef.current);
      writeTimerRef.current = null;
    }
    try { sessionStorage.removeItem(draftKeyFor(activeIdRef.current)); } catch {}

    setValue("");
    insertedAssetMentionsRef.current.clear();
    resetMentions();
    // Attach only the actively selected image(s) — the reference (resolved
    // above) — in pick order.
    // Carry the asset id through (it's already on each draft image from the
    // upload/mention). The server accumulates these into the conversation's
    // live shared-image set so the creative phase can classify + bind images
    // the user shares at ANY point, not just the ones frozen into the plan.
    const productImages = buildProductImages(selected);

    // Sending from a not-yet-created conversation (idle view) creates a new
    // chat. The row belongs to the chat it was used in, so hand the working set
    // off to the new conversation's instance via the module-scoped baton (the
    // idle instance unmounts the moment the panel flips to the active view, so
    // React state can't carry it across). The new instance adopts it on the
    // first real conversation id it reaches, keeping the row in view across the
    // handoff and persisting it to that chat until the user removes it. Detach
    // from text-sync (fromMention cleared) since the text is now empty.
    if (!activeIdRef.current) {
      pendingWorkingSetCarryover =
        draftImages.length > 0
          ? {
              draftImages: draftImages.map((i) => (i.fromMention ? { ...i, fromMention: false } : i)),
              activeImageIds: Array.from(activeImageIds),
              multiSelectOrder: [...multiSelectOrder],
            }
          : null;
      setDraftImages([]);
      setActiveImageIds(new Set());
      setMultiSelectOrder([]);
    } else {
      // Existing conversation: the working set persists across messages so the
      // user keeps the reference in view. Their mention tokens just left the
      // (now-cleared) text, so detach these images from text-sync — they become
      // an independent working set, removable only via the row's X. Batched
      // with setValue("") above so the reverse-sync effect sees them already
      // detached and leaves them in place.
      setDraftImages((prev) => prev.map((i) => (i.fromMention ? { ...i, fromMention: false } : i)));
    }

    // Brief visual feedback (scale animation). Released synchronously so the
    // textarea stays usable during the in-flight stream — orchestration owns
    // the stream lifecycle and the queue, awaiting here would lock the input
    // for the entire stream duration.
    setIsSubmitting(true);
    Promise.resolve()
      // Auto on for a category → send "auto" so the server resolves the best
      // model for this turn. Trailing { videoModel, imageModel } rides the
      // orchestration's additionalExtraBody arg (position 11) straight into the
      // request body. No orchestration signature change.
      .then(() =>
        onSubmit(
          messageContent, resolvedMentions, modelPrefs.wireValue("chat"),
          null, null, productImages, null, null, null, null,
          { videoModel: modelPrefs.wireValue("video"), imageModel: modelPrefs.wireValue("image") },
        ),
      )
      .catch((err) => console.error("[ChatInput] submit failed:", err));
    setTimeout(() => setIsSubmitting(false), 150);
  }, [value, draftImages, activeImageIds, multiSelectOrder, disabled, isLoading, products, assets, modelPrefs, onSubmit, resetMentions]);

  const handleOptionSelect = useCallback(
    (option) => {
      if (option.type === "product") {
        // Product → inline @mention token (NOT a thumbnail). The token is the
        // reference; the server resolves the product image by id for the image
        // tools, and the product is not counted as a user-supplied creative.
        // Replace the trigger the user typed with the token.
        const token = `@${option.label}`;
        const before = value.slice(0, trigger.triggerIndex);
        const after = value.slice(trigger.triggerIndex + 1 + (trigger.query?.length || 0));
        const needsTrail = after.length === 0 || !/^\s/.test(after);
        const cleaned = `${before}${token}${needsTrail ? " " : ""}${after}`;
        const cursor = before.length + token.length + (needsTrail ? 1 : 0);
        setValue(cleaned);
        pendingCursorRef.current = cursor;
        handleInputChange(cleaned, cursor);
        inputRef.current?.focus();
        return;
      } else if (option.type === "asset") {
        // Asset → add the thumbnail to the row AND drop a #label token in the
        // text (parity with @product). The token keeps the asset's name visible
        // in chat, and the row derives its highlight from the token. Replace the
        // trigger the user typed with the token.
        if (option.url) {
          setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label, isVideo: !!option.isVideo }]));
        }
        const token = `#${option.label}`;
        const before = value.slice(0, trigger.triggerIndex);
        const after = value.slice(trigger.triggerIndex + 1 + (trigger.query?.length || 0));
        const needsTrail = after.length === 0 || !/^\s/.test(after);
        const cleaned = `${before}${token}${needsTrail ? " " : ""}${after}`;
        const cursor = before.length + token.length + (needsTrail ? 1 : 0);
        setValue(cleaned);
        pendingCursorRef.current = cursor;
        handleInputChange(cleaned, cursor);
        inputRef.current?.focus();
        return;
      }
    },
    [value, trigger, handleInputChange]
  );

  const openSearchModal = useCallback((type) => {
    setSearchModalType(type);
    setSearchModalOpen(true);
  }, []);

  const insertTrigger = useCallback((triggerChar) => {
    const el = inputRef.current;
    const cursorPos = el?.selectionStart ?? value.length;
    const before = value.slice(0, cursorPos);
    const after = value.slice(cursorPos);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const insertion = `${needsLeadingSpace ? " " : ""}${triggerChar}`;
    const newValue = `${before}${insertion}${after}`;
    const newCursor = cursorPos + insertion.length;
    setValue(newValue);
    pendingCursorRef.current = newCursor;
    handleInputChange(newValue, newCursor);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [value, handleInputChange]);

  const clearTriggerAndAddNew = useCallback((type) => {
    if (trigger) {
      const before = value.slice(0, trigger.triggerIndex);
      const after = value.slice(trigger.triggerIndex + 1 + (trigger.query?.length || 0));
      const cleaned = (before + after).trimEnd();
      setValue(cleaned);
      handleInputChange(cleaned, trigger.triggerIndex);
    }
    onAddNew?.(type);
  }, [trigger, value, onAddNew, handleInputChange]);

  const handleKeyDown = useCallback(
    (e) => {
      const handled = mentionKeyDown(e);
      if (handled?.select) {
        handleOptionSelect(handled.select);
        return;
      }
      if (handled?.showMore) {
        e.stopPropagation();
        openSearchModal(trigger?.type);
        return;
      }
      if (handled?.addNew) {
        clearTriggerAndAddNew(handled.addNew);
        return;
      }
      if (handled) return;
      // Esc stops Blot's in-flight reply (parity with the Stop button). Placed
      // after the mention handling so an open @/# dropdown consumes Esc first
      // (close the dropdown, then a second Esc stops the stream).
      if (e.key === "Escape" && isLoading && onStop) {
        e.preventDefault();
        onStop();
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        // Mid-stream Enter is a no-op: block the submit (handleSubmit also guards
        // on isLoading) and swallow the keystroke so it neither sends nor drops a
        // newline into the draft. The user stops first, then sends.
        e.preventDefault();
        handleSubmit();
      }
    },
    [mentionKeyDown, handleOptionSelect, handleSubmit, openSearchModal, trigger?.type, clearTriggerAndAddNew, isLoading, onStop]
  );

  const handleChange = useCallback(
    (e) => {
      const newValue = e.target.value;
      setValue(newValue);
      handleInputChange(newValue, e.target.selectionStart);
      resizeTextarea();
      // The user is typing again — drop any pending restore so a later
      // out-of-credits (e.g. from a button action) can't resurrect old text.
      pendingCreditRestore = null;

      /**
       * ⚠️ DELETING A COMPETITOR AD'S TOKEN REMOVES THE AD, AND ONLY A COMPETITOR
       * AD'S. A library asset's thumbnail is a working SET — it outlives each
       * message so the owner can keep re-tagging the same image by clicking it,
       * and its token going away only deselects it. A research reference has no
       * such life: it arrived because a prompt referenced it, it is in no
       * library, and the row's only handle on it is that token. Left behind, it
       * is a thumbnail the owner cannot re-tag by clicking (the ad is gone from
       * `assets`) and cannot explain.
       *
       * ⚠️ IT LIVES IN handleChange, NOT AN EFFECT ON `value`. The text is also
       * cleared programmatically — by submit, by a conversation switch, by the
       * credit-restore baton — and an effect could not tell those from a
       * deletion, so it would silently bin the reference every time a message was
       * sent. This fires only when a person edited the box.
       */
      setDraftImages((prev) => {
        const next = prev.filter(
          (i) => !i.isReference || !i.name || tokenInText(newValue, `#${i.name}`),
        );
        return next.length === prev.length ? prev : next;
      });
    },
    [handleInputChange, resizeTextarea]
  );

  // Restore the just-sent text when a send bounces for lack of credits. The
  // modal is opened by the panel; here we only put the words back so the user
  // can top up and resend without retyping. Reads the module-scoped baton so it
  // works whether the send stayed in this instance (existing chat) or remounted
  // into a new one (new chat). Guarded on an empty composer so a button-triggered
  // out-of-credits (nothing pending) or a resend after typing is a no-op.
  useEffect(() => {
    function onOOC() {
      const text = pendingCreditRestore;
      if (!text || value) return; // nothing pending, or the user already typed
      pendingCreditRestore = null;
      setValue(text);
      try {
        sessionStorage.setItem(draftKeyFor(activeIdRef.current), serializeDraft(activeIdRef.current, text, draftImages));
      } catch {}
    }
    // ⚠️ BOTH BILLING BLOCKS RESTORE THE DRAFT. A trial that lapses mid-sentence
    // eats the user's typing exactly like an out-of-credits bounce does, and
    // losing a paragraph is a worse first impression of the paywall than the
    // paywall itself.
    window.addEventListener("blot:out-of-credits", onOOC);
    window.addEventListener("blot:trial-over", onOOC);
    return () => {
      window.removeEventListener("blot:out-of-credits", onOOC);
      window.removeEventListener("blot:trial-over", onOOC);
    };
  }, [value, draftImages]);

  // Commit a confirmed selection from the picker modal. The modal stages the
  // user's picks and only calls this on Enter / the Add button — clicking away
  // cancels and commits nothing. Takes the full batch at once so multiple
  // product tokens compose in a single pass instead of clobbering each other
  // through stale `value` state.
  const handleModalCommit = useCallback(
    (options) => {
      const list = (Array.isArray(options) ? options : [options]).filter(Boolean);
      const close = () => { setSearchModalOpen(false); inputRef.current?.focus(); };
      if (list.length === 0) { close(); return; }

      // Assets → thumbnails in the row. Products → no thumbnail (ChatImageRow is
      // assets-only). BOTH get an inline token (#asset / @product) so the
      // reference stays visible in chat and the row derives its highlight from
      // the asset token.
      const assetOpts = list.filter((o) => o.type === "asset" && o.url);
      if (assetOpts.length) {
        setDraftImages((prev) => {
          const next = [...prev];
          for (const a of assetOpts) {
            if (!next.some((i) => i.id === a.id)) {
              next.push({ id: a.id, url: a.url, name: a.label, isVideo: !!a.isVideo });
            }
          }
          return next;
        });
      }

      // Strip the open trigger query the user typed, then append each token,
      // threading the running text so every token lands instead of the last
      // write winning. Assets first (their thumbnails were just added), then
      // products.
      const tokens = [
        ...assetOpts.map((a) => `#${a.label}`),
        ...list.filter((o) => o.type === "product").map((p) => `@${p.label}`),
      ];
      let text = value;
      let insertAt = value.length;
      if (trigger) {
        const before = value.slice(0, trigger.triggerIndex);
        const after = value.slice(trigger.triggerIndex + 1 + (trigger.query?.length || 0));
        text = before + after;
        insertAt = before.length;
      }
      for (const token of tokens) {
        if (tokenInText(text, token)) continue;
        const b = text.slice(0, insertAt);
        const a = text.slice(insertAt);
        const needsLead = b.length > 0 && !/\s$/.test(b);
        const needsTrail = a.length === 0 || !/^\s/.test(a);
        const insertion = `${needsLead ? " " : ""}${token}${needsTrail ? " " : ""}`;
        text = `${b}${insertion}${a}`;
        insertAt = b.length + insertion.length;
      }
      if (text !== value) {
        setValue(text);
        pendingCursorRef.current = insertAt;
        handleInputChange(text, insertAt);
      }

      close();
    },
    [value, trigger, handleInputChange]
  );

  const closeSearchModal = useCallback(() => setSearchModalOpen(false), []);

  return {
    value,
    setValue,
    inputRef,
    containerRef,
    isSubmitting,
    isDragOver,
    isUploadingDrop,
    uploadKind,
    modelPrefs,
    searchModalOpen,
    searchModalType,
    closeSearchModal,
    openSearchModal,
    dropdownLeft,
    trigger,
    options,
    hasMore,
    highlightedIndex,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleSubmit,
    handleKeyDown,
    handleChange,
    handleOptionSelect,
    handleModalCommit,
    onHighlightIndex: setHighlightedIndex,
    draftImages,
    setDraftImages,
    activeImageIds,
    setActiveImageIds,
    multiSelectOrder,
    setMultiSelectOrder,
    pendingCursorRef,
    clearTriggerAndAddNew,
    insertTrigger,
    insertAssetMention,
    removeAssetMention,
    canSubmit: (!!value.trim() || draftImages.length > 0) && !isSubmitting && !disabled,
  };
}
