"use client";

import { useState, useRef, useCallback } from "react";
import { ArrowUpTrayIcon, CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";

const VIABILITY_LABELS = {
  skip: "Too few matches for a lookalike audience",
  marginal: "Marginal match count -- lookalike may underperform",
  useful: "Strong match count for lookalike targeting",
  strong: "Excellent match count for lookalike targeting",
  processing: "Meta is still processing your list -- lookalike targeting not yet available",
};

/**
 * Step: Customer list upload.
 * CSV with email column (phone optional). Skippable.
 * Uploads to Meta Custom Audiences, checks match count for lookalike viability.
 */
export default function IntakeCustomerListCard({
  previousData, onSelect, onSkip, onPrev, onChatAbout, disabled,
}) {
  const [phase, setPhase] = useState(previousData?.audienceId ? "done" : "idle");
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(previousData || null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  const parseCSV = useCallback((text) => {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0].toLowerCase().split(",").map((h) => h.trim());
    const emailIdx = headers.findIndex((h) => h === "email" || h === "e-mail");
    const phoneIdx = headers.findIndex((h) => h === "phone" || h === "telephone" || h === "mobile");
    if (emailIdx < 0) return [];
    return lines.slice(1).map((line) => {
      const cols = line.split(",").map((c) => c.trim());
      return { email: cols[emailIdx] || "", phone: phoneIdx >= 0 ? cols[phoneIdx] : "" };
    }).filter((r) => r.email);
  }, []);

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setError(null);
  };

  const handleUpload = useCallback(async () => {
    if (!file) return;
    setPhase("uploading");
    setError(null);

    try {
      const text = await file.text();
      const customers = parseCSV(text);
      if (customers.length === 0) {
        setError("No valid emails found. CSV needs an \"email\" column header.");
        setPhase("idle");
        return;
      }

      const res = await fetch("/api/ads/meta/audiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customers, name: file.name.replace(/\.csv$/i, "") }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Upload failed");
      }
      const data = await res.json();

      // Poll for match count (Meta needs time to process)
      setPhase("processing");
      const matchCount = await pollMatchCount(data.audienceId);

      const viability = matchCount === -1
        ? "processing"
        : matchCount < 100 ? "skip" : matchCount < 500 ? "marginal" : matchCount >= 10000 ? "strong" : "useful";
      setResult({
        source: "csv",
        audienceId: data.audienceId,
        customerCount: data.hashedRows,
        matchCount,
        viability,
        label: `${data.hashedRows} customers uploaded`,
      });
      setPhase("done");
    } catch (err) {
      console.error("[CustomerList] Upload failed:", err);
      setError(err.message || "Upload failed. Check your Meta connection.");
      setPhase("idle");
    }
  }, [file, parseCSV]);

  const handleContinue = () => {
    onSelect(result);
  };

  return (
    <div className="space-y-3">
      {phase === "idle" && (
        <>
          <DropZone
            file={file}
            inputRef={inputRef}
            onChange={handleFileChange}
            onUpload={handleUpload}
            disabled={disabled}
          />
          {error && <p className="text-[12px] text-apricot">{error}</p>}
        </>
      )}

      {(phase === "uploading" || phase === "processing") && (
        <div className="flex items-center gap-2 py-4 justify-center">
          <div className="w-4 h-4 border-2 border-plum/30 border-t-plum rounded-full animate-spin" />
          <span className="text-[13px] text-ink/60">
            {phase === "uploading" ? "Uploading customer list..." : "Checking match count..."}
          </span>
        </div>
      )}

      {phase === "done" && result && (
        <div className="rounded-lg border border-slate/15 p-3 space-y-2">
          <div className="flex items-center gap-2">
            <CheckCircleIcon className="w-4 h-4 text-emerald-500" />
            <span className="text-[13px] font-medium text-ink">{result.label}</span>
          </div>
          {result.viability === "processing" ? (
            <div className="flex items-start gap-2">
              <ExclamationTriangleIcon className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-[12px] text-ink/70">Meta is still matching your list</p>
                <p className="text-[11px] text-ink/50">You can continue now -- we'll build the plan without lookalike targeting. You can re-upload later to add it.</p>
              </div>
            </div>
          ) : result.matchCount != null && result.matchCount >= 0 ? (
            <div className="flex items-start gap-2">
              {result.viability === "useful" || result.viability === "strong" ? (
                <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
              ) : (
                <ExclamationTriangleIcon className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
              )}
              <div>
                <p className="text-[12px] text-ink/70">{result.matchCount.toLocaleString()} matched on Meta</p>
                <p className="text-[11px] text-ink/50">{VIABILITY_LABELS[result.viability]}</p>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={phase === "done" ? handleContinue : onSkip}
        continueLabel={phase === "done" ? "Continue" : "Skip"}
        continueDisabled={phase === "uploading" || phase === "processing"}
        disabled={disabled}
      />
    </div>
  );
}

function DropZone({ file, inputRef, onChange, onUpload, disabled }) {
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        className="w-full flex flex-col items-center gap-2 py-4 px-3 rounded-lg border border-dashed border-slate/25 hover:border-plum/30 hover:bg-plum/3 transition-colors"
      >
        <ArrowUpTrayIcon className="w-5 h-5 text-slate/40" />
        <span className="text-[13px] text-ink/60">
          {file ? file.name : "Choose a CSV file with customer emails"}
        </span>
        <span className="text-[11px] text-slate/40">CSV with email column (phone optional)</span>
      </button>
      <input ref={inputRef} type="file" accept=".csv" onChange={onChange} className="hidden" />
      {file && (
        <button
          type="button"
          onClick={onUpload}
          disabled={disabled}
          className="w-full py-2 text-[13px] font-medium text-plum bg-plum/8 rounded-lg hover:bg-plum/15 transition-colors"
        >
          Upload and match
        </button>
      )}
    </div>
  );
}

/** Poll Meta for audience match count. Tries up to 6 times over ~30s. */
async function pollMatchCount(audienceId) {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    try {
      const res = await fetch(`/api/ads/meta/audiences?audienceId=${audienceId}`);
      if (!res.ok) continue;
      const data = await res.json();
      if (data.approximateCount >= 0) return data.approximateCount;
    } catch { /* retry */ }
  }
  return -1; // Still processing
}
