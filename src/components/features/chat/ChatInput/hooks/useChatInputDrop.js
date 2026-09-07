"use client";

import { useState, useCallback } from "react";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB (match api/assets/upload)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "application/pdf"];
// Videos take a different route (signed URL -> `videos` bucket -> finalize), so
// they get their own ceiling. onUploadFile routes by type; see useChatOrchestration.
const MAX_VIDEO_DROP_SIZE = 100 * 1024 * 1024; // 100MB (match api/assets/video-upload-url)
const VIDEO_EXTS = ["mp4", "mov", "webm"];

// Some browsers report an empty `file.type` for .mov, so fall back to extension.
function isVideoDrop(file) {
  if ((file.type || "").startsWith("video/")) return true;
  return VIDEO_EXTS.includes((file.name?.split(".").pop() ?? "").toLowerCase());
}

/**
 * Store an ad template as a reference — MULTIPART, not the JSON url path.
 *
 * ⚠️ THE REASON IS SSRF, AND IT IS NOT NEGOTIABLE. /api/chat/reference-upload's
 * JSON branch fetches the url SERVER-SIDE, so it is host-allowlisted to Meta's
 * CDN (`isMetaCdnUrl`) — a route that fetches whatever url it is handed is an
 * SSRF hole. Handing it "/ad-templates/x.webp" returns 403 "Host not allowed",
 * and widening that allowlist to our own origin would re-open the exact hole the
 * allowlist exists to close. The multipart branch already accepts anything
 * "already in the browser", and a template is: the grid is drawing this file
 * right now, so the fetch below is a cache hit and crosses no network.
 *
 * A competitor ad cannot take this path — its bytes are on a CDN the browser
 * would have to download first, which is the round trip the JSON branch deleted.
 */
async function postTemplateFile(url, name) {
  const blob = await (await fetch(url)).blob();
  const body = new FormData();
  // ⚠️ THE TOKEN KEEPS ITS LABEL, THE FILE GETS THE REAL EXTENSION. `name` is a
  // display token ("Before-and-after.jpg") and deliberately need not match the
  // bytes — but `filename` becomes the storage path, and a .jpg path holding
  // image/webp is a mismatch the next reader has to work out.
  const ext = (blob.type.split("/")[1] || "webp").replace(/[^a-z0-9]/gi, "");
  const base = name.replace(/\.[a-z0-9]+$/i, "") || "template";
  body.append("file", new File([blob], `${base}.${ext}`, { type: blob.type }));
  return fetch("/api/chat/reference-upload", { method: "POST", body });
}

export default function useChatInputDrop({
  inputRef,
  draftImages,
  setDraftImages,
  onUploadFile,
  onInsertAssetMention,
  onInsertProductMention,
  // Told when a competitor ad starts and finishes storing, so submit can wait on
  // it. The attach itself is deliberately fire-and-forget for the UI's sake.
  onReferencePending,
  onReferenceSettled,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadingDrop, setIsUploadingDrop] = useState(false);
  // What's being uploaded, so the overlay can name it. "file" covers the PDF
  // case, where neither "image" nor "video" is honest.
  const [uploadKind, setUploadKind] = useState("image");

  const handleDragOver = useCallback((e) => {
    if (e.dataTransfer.types?.includes("application/json") || e.dataTransfer.types?.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback(() => setIsDragOver(false), []);

  /**
   * Put a competitor ad into the composer as a REFERENCE image.
   *
   * ⚠️ SHARED BY THE DRAG AND THE CLICK, WHICH IS WHY IT IS A FUNCTION AND NOT
   * INLINE IN handleDrop ANY MORE. Clicking a card in the Research panel does
   * the same thing dragging it did, and the half of this that matters — reference
   * upload, no `assets` row, name collision handling — is the half that would
   * have been copied and then drifted.
   *
   * ⚠️ REFERENCE ONLY. The bytes go to /api/chat/reference-upload, which stores
   * them WITHOUT an `assets` row: the owner is asking for an ad LIKE this one,
   * not adding a competitor's creative to their own library. Saving stays an
   * explicit click (the card's bookmark).
   *
   * ⚠️ AND IT STILL RE-HOSTS RATHER THAN LINKING. We fetch through our
   * same-origin proxy (defeats CORS and ad blockers), and the image models fetch
   * reference urls themselves — Meta's are signed and expire within days.
   *
   * @param {{id: string, fetchUrl: string, name?: string}} ad
   * @param {{insertMention?: boolean, replace?: boolean}} [opts] — `insertMention`
   *   is false when the CALLER is about to write the whole prompt, token
   *   included. The token is what selects an image at submit, so it must end up
   *   in the text either way; inserting it here too would leave the composer
   *   holding it twice. `replace` swaps out any OTHER competitor ad — true for a
   *   click (which rewrites the prompt, so a second one means instead), false for
   *   a drag (which appends, so two ads are two deliberate references).
   * @returns {Promise<string|null>} the `#name` token's name, or null if nothing
   *   was attached (already present, or the fetch failed).
   */
  const attachResearchReference = useCallback((ad, { insertMention = true, replace = false } = {}) => {
    if (!ad?.sourceUrl && !ad?.fetchUrl) return null;
    const existing = draftImages.find((i) => i.researchId === ad.id);
    if (existing) return existing.name;
    // What survives this attach. `replace` drops the OTHER competitor ads and
    // nothing else — a library asset in the row belongs to the owner and is not
    // this feature's to bin. See the note on the option at the call site.
    const kept = replace ? draftImages.filter((i) => !i.isReference) : draftImages;

    /**
     * ⚠️ THE NAME IS DECIDED HERE, NOT AFTER THE UPLOAD, AND THAT IS WHAT MAKES
     * THE WHOLE THING INSTANT. It used to come from the fetched blob's MIME type,
     * which meant the composer could not write a single character until two
     * network round trips had finished. The token is a LABEL in the text — it
     * never has to match the stored file's extension — so ".jpg" is enough and
     * the prompt can be on screen in the same frame as the click.
     */
    const base = (ad.name || "reference").replace(/[^a-z0-9-_]+/gi, "-").slice(0, 40) || "reference";
    // The row's #name token is what selects an image at submit, so two ads from
    // the same brand can't share a name. Suffix only on an actual collision.
    const name = kept.some((i) => i.name === `${base}.jpg`)
      ? `${base}-${String(ad.id).slice(-4)}.jpg`
      : `${base}.jpg`;
    const rowId = `ref:${ad.id}`;

    /**
     * ⚠️ THE ROW PAINTS FROM THE CDN URL THE CARD IS ALREADY SHOWING. The bytes
     * are in the browser's cache, so the thumbnail appears in the same frame and
     * the durable url swaps in underneath it when the store lands. isReference
     * keeps this out of the asset-id plumbing at submit: the id is synthetic (row
     * identity only), not a library row.
     */
    setDraftImages((prev) => {
      if (prev.some((i) => i.researchId === ad.id)) return prev;
      const base = replace ? prev.filter((i) => !i.isReference) : prev;
      return [...base, {
        id: rowId, url: ad.previewUrl || ad.fetchUrl, name,
        researchId: ad.id, isReference: true, pending: true,
        // ⚠️ TIED TO ITS `#token` UNTIL THE MESSAGE IS SENT. Deleting the token
        // from the composer takes this thumbnail with it — an ad the owner has
        // un-named is an ad they are no longer asking about, and leaving it in
        // the row means the next send silently carries a reference they thought
        // they had removed. The reverse-sync lives in useChatInput's reconcile
        // effect; submit clears this flag so the ad survives as a working set
        // afterwards, which is why the flag exists rather than a bare isReference
        // check.
        fromMention: true,
      }];
    });
    if (insertMention) {
      onInsertAssetMention?.(name);
      inputRef.current?.focus();
    }

    /**
     * ⚠️ THE STORE RUNS BEHIND THE UI, AND SUBMIT WAITS ON IT — see
     * pendingReferences in useChatInput. A reference sent before this resolves
     * carries a Meta CDN url that is signed, expiring, and about to be fetched by
     * an image model hours later; the request has to be the one that waits, not
     * the person.
     */
    const stored = (async () => {
      try {
        const up = ad.source === "template"
          ? await postTemplateFile(ad.fetchUrl, name)
          : await fetch("/api/chat/reference-upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: ad.sourceUrl || ad.fetchUrl, name }),
          });
        const data = await up.json();
        if (!up.ok || !data?.url) throw new Error(data?.error || "Could not add that image");
        setDraftImages((prev) =>
          prev.map((i) => (i.id === rowId ? { ...i, url: data.url, pending: false } : i)),
        );
        return data.url;
      } catch (err) {
        // Drop the row rather than leave a thumbnail that would send a url the
        // model cannot read. The alert says why; the composer keeps the text.
        setDraftImages((prev) => prev.filter((i) => i.id !== rowId));
        alert(err.message || "Could not add that image");
        return null;
      } finally {
        onReferenceSettled?.(rowId);
      }
    })();
    onReferencePending?.(rowId, stored);

    return name;
  }, [draftImages, setDraftImages, onInsertAssetMention, inputRef, onReferencePending, onReferenceSettled]);

  const handleDrop = useCallback(
    async (e) => {
      e.preventDefault();
      setIsDragOver(false);

      const files = e.dataTransfer.files;
      if (files?.length > 0 && onUploadFile) {
        const file = files[0];
        const isVideo = isVideoDrop(file);
        if (!isVideo && !ALLOWED_TYPES.includes(file.type)) {
          alert("Invalid file type. Allowed: JPG, PNG, GIF, WebP, SVG, PDF, MP4, MOV, WebM");
          return;
        }
        if (isVideo ? file.size > MAX_VIDEO_DROP_SIZE : file.size > MAX_FILE_SIZE) {
          alert(isVideo ? "Video exceeds the 100MB limit" : "File size exceeds 10MB limit");
          return;
        }
        try {
          setUploadKind(isVideo ? "video" : file.type === "application/pdf" ? "file" : "image");
          setIsUploadingDrop(true);
          // onUploadFile routes by media type: a video goes to the `videos`
          // bucket via the signed-URL flow and is saved to the user's library
          // just like an image, so it's there for later reuse.
          const asset = await onUploadFile(file);
          if (asset) {
            const name = asset.file_name || file.name;
            setDraftImages((prev) =>
              prev.some((i) => i.id === asset.id)
                ? prev
                : [...prev, { id: asset.id, url: asset.url, name, isVideo }]
            );
            onInsertAssetMention?.(name);
            inputRef.current?.focus();
          }
        } catch (err) {
          alert(err.message || "Failed to upload file");
        } finally {
          setIsUploadingDrop(false);
        }
        return;
      }

      const json = e.dataTransfer.getData("application/json");
      if (!json) return;
      try {
        const parsed = JSON.parse(json);

        // Research drop — a competitor ad/post card dragged from the Research
        // panel, or an ad template dragged from Creatives. Identical to clicking
        // one; see attachResearchReference above for why it re-hosts and why it
        // never creates an `assets` row.
        //
        // ⚠️ BOTH SOURCES, OR THE DRAG SILENTLY DOES NOTHING. This read `=== "research"`
        // only, so a dragged template fell through to the asset branch below,
        // failed its `url && name` guard and returned with no row, no token and
        // no error — the exact "click works, drag does not" split media.js warns
        // about. The two differ only in how the bytes are stored, which is
        // attachResearchReference's business, not the drop handler's.
        if ((parsed.source === "research" || parsed.source === "template") && parsed.fetchUrl) {
          attachResearchReference(parsed);
          return;
        }

        // Product drop — insert an inline @ProductTitle mention token, NOT a
        // thumbnail. ChatImageRow is assets-only; the server resolves the
        // product's image from the mention for the image tools, and the product
        // is not counted as a user-supplied creative.
        if (parsed.type === "product" && parsed.title) {
          onInsertProductMention?.(parsed.title);
          inputRef.current?.focus();
          return;
        }

        // Single asset drop — add the thumbnail to the row and drop a #name
        // token so it's referenced and highlighted (the row derives its
        // highlight from the token).
        const { id, url, name, isVideo } = parsed;
        if (!url || !name) return;
        setDraftImages((prev) =>
          prev.some((i) => i.id === id) ? prev : [...prev, { id, url, name, isVideo: !!isVideo }],
        );
        onInsertAssetMention?.(name);
        inputRef.current?.focus();
      } catch (_) {}
    },
    [setDraftImages, onUploadFile, attachResearchReference, onInsertAssetMention, onInsertProductMention, inputRef]
  );

  return { isDragOver, isUploadingDrop, uploadKind, handleDragOver, handleDragLeave, handleDrop, attachResearchReference };
}
