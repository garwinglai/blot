"use client";

import { useState, useCallback, useRef } from "react";
import { mutate } from "swr";

/**
 * Canva brand kit sync for Settings flow.
 * Fetches Canva brand kit + existing DB data, detects conflicts,
 * and lets the user resolve them before writing to DB.
 */
export default function useSettingsCanvaSync() {
  const [status, setStatus] = useState("idle"); // idle | syncing | done | error | no_brand_kit
  const [error, setError] = useState(null);
  const [conflict, setConflict] = useState(null);
  const canvaRef = useRef(null);

  const startSync = useCallback(async () => {
    setStatus("syncing");
    setError(null);
    setConflict(null);

    try {
      const [canvaRes, brandRes] = await Promise.all([
        fetch("/api/brand-kit/canva-sync", { method: "POST" }),
        fetch("/api/brand-kit"),
      ]);

      const canvaData = await canvaRes.json();
      if (canvaData.error) {
        setError(canvaData.error === "token_expired" ? "Canva session expired — please reconnect" : "Could not fetch brand kit");
        setStatus("error");
        return;
      }

      const dbData = await brandRes.json();
      const canvaHasColors = !!(canvaData.colors?.primary?.[0]?.hex || canvaData.colors?.secondary?.[0]?.hex);
      const canvaHasFonts = canvaData.fonts?.length > 0;

      if (!canvaHasColors && !canvaHasFonts) {
        setStatus("no_brand_kit");
        return;
      }

      const existingHasColors = !!(dbData.brand_colors?.primary?.[0]?.hex || dbData.brand_colors?.secondary?.[0]?.hex);
      const existingHasFonts = dbData.typography_styles?.values?.length > 0;
      const hasConflict = (canvaHasColors && existingHasColors) || (canvaHasFonts && existingHasFonts);

      canvaRef.current = canvaData;

      if (hasConflict) {
        setConflict({
          canva: { colors: canvaData.colors, fonts: canvaData.fonts },
          existing: { colors: dbData.brand_colors, fonts: dbData.typography_styles?.values },
        });
        setStatus("done");
      } else {
        // No conflict — auto-apply Canva data
        await applyCanvaData(canvaData, { useColors: canvaHasColors, useFonts: canvaHasFonts });
        setStatus("done");
      }
    } catch {
      setError("Something went wrong");
      setStatus("error");
    }
  }, []);

  const resolveConflict = useCallback(async ({ useCanvaColors, useCanvaFonts }) => {
    const canvaData = canvaRef.current;
    if (!canvaData) return;
    await applyCanvaData(canvaData, { useColors: useCanvaColors, useFonts: useCanvaFonts });
  }, []);

  // Set connected state directly (skip brand kit sync — Canva Connect API has no /brand-kits endpoint)
  const setConnected = useCallback(() => {
    setStatus("done");
    setError(null);
    setConflict(null);
  }, []);

  return { status, error, conflict, startSync, resolveConflict, setConnected };
}

async function applyCanvaData(canvaData, { useColors, useFonts }) {
  const body = {};
  if (useColors && canvaData.colors) body.brand_colors = canvaData.colors;
  if (useFonts && canvaData.fonts?.length > 0) body.typography_styles = { mode: "fonts", values: canvaData.fonts };

  if (Object.keys(body).length > 0) {
    await fetch("/api/brand-kit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    mutate("brand-kit");
  }
}
