"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { buildBrushMaskDataUrl, maskToApricotOverlay } from "./maskUtils";

function loadMeta(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 1024, height: 1024 });
    img.src = url;
  });
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.suggestion || data.error || "Request failed");
  return data;
}

/**
 * State for the Canvas studio: the active image, a history of images (every one
 * the user added + every edit), the active selection (Brush strokes or a Smart
 * Select mask), and the two AI calls (segment + edit). Adding an image appends
 * to history and makes it active; clicking a thumbnail makes it active (and it's
 * the image sent to AI). In-memory only — "Save to Assets" persists.
 */
export default function useCanvasStudio(seedImageUrl) {
  const [image, setImage] = useState(null); // active entry { id, url, width, height, label }
  const [history, setHistory] = useState([]);
  const [tool, setTool] = useState("select");
  const [brushLines, setBrushLines] = useState([]);
  const [selection, setSelection] = useState(null); // { maskUrl, overlaySrc }
  const [busy, setBusy] = useState(null); // null | "selecting" | "editing"
  const [error, setError] = useState(null);
  const idRef = useRef(0);
  const nextId = () => `c${(idRef.current += 1)}`;

  const clearSelection = useCallback(() => {
    setBrushLines([]);
    setSelection(null);
  }, []);

  // Append an image to the history and make it active (does NOT reset history),
  // so the user can stack multiple source images and switch between them.
  const addImage = useCallback(async (url, label = "Image") => {
    setError(null);
    clearSelection();
    const meta = await loadMeta(url);
    const entry = { id: nextId(), url, ...meta, label };
    setImage(entry);
    setHistory((h) => [...h, entry]);
  }, [clearSelection]);

  // Seed from the panel (e.g. "Edit in Canvas" from Assets) on first arrival.
  // Guard on the url so it seeds once per distinct seed (and survives StrictMode's
  // double-invoked effects) instead of appending a duplicate.
  const seededRef = useRef(null);
  useEffect(() => {
    if (seedImageUrl && seededRef.current !== seedImageUrl) {
      seededRef.current = seedImageUrl;
      addImage(seedImageUrl, "Original");
    }
  }, [seedImageUrl, addImage]);

  const selectThumb = useCallback((entry) => {
    clearSelection();
    setError(null);
    setImage(entry);
  }, [clearSelection]);

  const removeFromHistory = useCallback((entry) => {
    const next = history.filter((e) => e.id !== entry.id);
    setHistory(next);
    if (image?.id === entry.id) {
      clearSelection();
      setImage(next[next.length - 1] || null);
    }
  }, [history, image, clearSelection]);

  const switchTool = useCallback((t) => {
    clearSelection();
    setTool(t);
  }, [clearSelection]);

  const segmentAt = useCallback(async (point) => {
    if (!image || busy) return;
    setBusy("selecting");
    setError(null);
    try {
      const { maskUrl } = await postJson("/api/canvas/segment", { imageUrl: image.url, point });
      const overlaySrc = await maskToApricotOverlay(maskUrl);
      setSelection({ maskUrl, overlaySrc });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }, [image, busy]);

  const hasSelection = brushLines.length > 0 || !!selection;

  const applyEdit = useCallback(async (prompt) => {
    if (!image || !prompt.trim() || busy) return;
    setBusy("editing");
    setError(null);
    try {
      // With a selection → masked inpaint; without → whole-image edit/generation.
      const maskUrl = selection
        ? selection.maskUrl
        : brushLines.length > 0
        ? buildBrushMaskDataUrl(brushLines, image.width, image.height)
        : null;
      const { imageUrl } = await postJson("/api/canvas/edit", {
        imageUrl: image.url,
        prompt,
        ...(maskUrl ? { maskUrl } : {}),
      });
      const meta = await loadMeta(imageUrl);
      const entry = { id: nextId(), url: imageUrl, ...meta, label: `Edit ${history.length}` };
      setImage(entry);
      setHistory((h) => [...h, entry]);
      clearSelection();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }, [image, hasSelection, selection, brushLines, history.length, busy, clearSelection]);

  return {
    image, history, tool, brushLines, selection, busy, error, hasSelection,
    addImage, selectThumb, removeFromHistory, switchTool, setBrushLines, segmentAt, applyEdit,
    clearSelection, setError,
  };
}
