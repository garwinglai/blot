"use client";

import { useState, useCallback } from "react";
import { mutate } from "swr";

export default function useCanvaImport() {
  const [status, setStatus] = useState("idle"); // idle|loading|selecting|importing|done|error
  const [designs, setDesigns] = useState([]);
  const [importResult, setImportResult] = useState(null);
  const [error, setError] = useState(null);
  const [needsConnect, setNeedsConnect] = useState(false); // false | "connect" | "reconnect"

  const browse = useCallback(async () => {
    setStatus("loading");
    setError(null);
    setNeedsConnect(false);
    try {
      const res = await fetch("/api/brand-kit/canva-browse", { method: "POST" });
      if (!res.ok) {
        let code = null;
        try { code = (await res.json())?.error; } catch { /* non-JSON */ }
        const connectState = code === "needs_reconnect" ? "reconnect"
          : (code === "not_connected" || res.status === 404) ? "connect"
            : false;
        setNeedsConnect(connectState);
        setError(
          connectState === "reconnect" ? "Your Canva connection expired."
            : connectState === "connect" ? "Connect Canva to import your designs."
              : "Failed to load Canva designs."
        );
        setStatus("error");
        return;
      }
      const data = await res.json();
      setDesigns(data.designs || []);
      setStatus("selecting");
    } catch {
      setError("Network error. Please try again.");
      setStatus("error");
    }
  }, []);

  const importDesigns = useCallback(async (designIds, designTitles) => {
    setStatus("importing");
    setError(null);
    try {
      const res = await fetch("/api/brand-kit/canva-export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designIds, designTitles }),
      });
      if (!res.ok) {
        setError("Import failed. Please try again.");
        setStatus("error");
        return;
      }
      const data = await res.json();
      setImportResult(data);
      setStatus("done");
      mutate("assets");
    } catch {
      setError("Network error during import.");
      setStatus("error");
    }
  }, []);

  const reset = useCallback(() => {
    setStatus("idle");
    setDesigns([]);
    setImportResult(null);
    setError(null);
    setNeedsConnect(false);
  }, []);

  return { status, designs, importResult, error, needsConnect, browse, importDesigns, reset };
}
