"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useCanvasSession } from "@/hooks/canvas/useCanvasSession";

// Stable per-source key for autosave: the asset id when known, else the URL's
// storage path (which survives signed-URL rotation).
function sourceKeyFor(assetId, url) {
  if (assetId) return assetId;
  if (!url) return null;
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

const isRemote = (e) => e && typeof e.url === "string" && !e.url.startsWith("data:");

// Persistable snapshot: the images (each with its own layers + crop) and the
// active id. Defensive filter drops any data-URL entry to keep rows lean.
function serializeSession(images, activeId) {
  const kept = (images || []).filter(isRemote);
  if (!kept.length) return null;
  const active = kept.some((i) => i.id === activeId) ? activeId : kept[kept.length - 1].id;
  return { doc: { activeId: active }, gallery: kept };
}

// On restore, re-point any image that was the source to the fresh signed URL.
function repoint(restored, oldUrl, newUrl) {
  if (!oldUrl || !newUrl || oldUrl === newUrl) return restored;
  const swap = (e) => (e && e.url === oldUrl ? { ...e, url: newUrl } : e);
  return { doc: restored.doc, gallery: (restored.gallery || []).map(swap) };
}

/**
 * Where this editing session comes from and how it survives a refresh: shows the
 * seed image at once, restores a saved session over it when one exists, and
 * autosaves real edits (debounced). The source asset itself is never touched.
 */
export default function useStudioSession({ s, seedImageUrl, seedAssetId, rawAssets, assetsLoading }) {
  // The source image this canvas session belongs to. Seeded from the panel; in a
  // blank-opened panel it's set when the user picks the first image.
  const [source, setSource] = useState(() => ({ assetId: seedAssetId || null, url: seedImageUrl || null }));
  // On refresh only the asset id survives (URLs are signed) — recover it from assets.
  const resolvedSeedUrl = source.url || (source.assetId ? (rawAssets || []).find((a) => a.id === source.assetId)?.url : null);
  const sessionKey = sourceKeyFor(source.assetId, resolvedSeedUrl);
  const { session, isLoading: sessionLoading, saveSession } = useCanvasSession(sessionKey);

  const hydratedRef = useRef(null);
  const seededRef = useRef(null);
  const [gaveUp, setGaveUp] = useState(false); // restore done but nothing to show (e.g. deleted asset)
  useEffect(() => { setGaveUp(false); }, [sessionKey]);

  // Show the seed image immediately — DON'T wait on the session fetch. This is
  // the hot path: most opens have no saved session, so blocking the image
  // download behind that round-trip just adds dead time. seedImage is race-safe,
  // so if a saved session does come back (below) it hydrates over this cleanly.
  useEffect(() => {
    if (!resolvedSeedUrl || seededRef.current === sessionKey) return;
    seededRef.current = sessionKey;
    s.seedImage(resolvedSeedUrl, "Original");
  }, [resolvedSeedUrl, sessionKey, s.seedImage]);

  // Restore in parallel: once the session fetch resolves, a saved session (with
  // edits) replaces the bare seed — saved edits still win. No session → keep the
  // seed. Runs once per source key.
  useEffect(() => {
    if (!sessionKey || sessionLoading || hydratedRef.current === sessionKey) return;
    if (session?.gallery?.length) {
      hydratedRef.current = sessionKey;
      s.hydrate(repoint({ doc: session.doc, gallery: session.gallery }, session.source_image_url, resolvedSeedUrl));
    } else if (resolvedSeedUrl) {
      // Seed effect already showed it; mark hydration settled so autosave runs.
      hydratedRef.current = sessionKey;
    } else if (!assetsLoading) {
      // No saved session and the source URL can't be resolved (e.g. deleted asset).
      hydratedRef.current = sessionKey;
      setGaveUp(true);
    }
    // else: source URL not resolved yet — wait for assets to load.
  }, [sessionKey, sessionLoading, session, resolvedSeedUrl, assetsLoading, s.hydrate]);

  // Restoring: we have a source to load but the image isn't on the canvas yet and
  // we haven't given up. Shows a loading state instead of the empty "add image".
  const restoring = !s.image && !!sessionKey && !gaveUp;

  // Autosave (debounced). Only after restore has settled, and only once there are
  // real edits — viewing an image shouldn't create a row. Writes editing state
  // only; the source asset is never touched.
  const snapshot = useMemo(() => serializeSession(s.history, s.activeId), [s.history, s.activeId]);
  const hasEdits = (s.history?.length || 0) > 1 || (s.history || []).some((i) => (i.layers?.length || 0) > 0 || i.crop);
  useEffect(() => {
    if (!sessionKey || sessionLoading || hydratedRef.current !== sessionKey) return;
    if (!snapshot || !hasEdits) return;
    const t = setTimeout(() => {
      saveSession({ sourceImageUrl: resolvedSeedUrl, doc: snapshot.doc, gallery: snapshot.gallery });
    }, 800);
    return () => clearTimeout(t);
  }, [snapshot, hasEdits, sessionKey, sessionLoading, resolvedSeedUrl, saveSession]);

  return { source, setSource, resolvedSeedUrl, restoring, hasEdits };
}
