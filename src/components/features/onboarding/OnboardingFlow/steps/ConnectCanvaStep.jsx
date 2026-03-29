"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { INTEGRATIONS } from "@/data/integrations";
import { useIntegrations } from "@/hooks";
import useOnboardingOAuth from "../useOnboardingOAuth";
import CanvaSelectionPanel from "./CanvaSelectionPanel";


export default function ConnectCanvaStep({ onCanvaData, onContinue, onBack, canvaImportState, onCanvaImportStateChange }) {
  const { connecting, lastResult, error: oauthError, startOAuth } = useOnboardingOAuth();
  const { integrations } = useIntegrations();
  const [phase, setPhase] = useState(canvaImportState?.hasImported ? "done" : "disconnected");
  const [browseData, setBrowseData] = useState(null);
  const [browseError, setBrowseError] = useState(null);
  const [selectedBrandKitId, setSelectedBrandKitId] = useState(canvaImportState?.selectedBrandKitId ?? null);
  const [selectedDesignIds, setSelectedDesignIds] = useState(canvaImportState?.importedDesignIds ?? []);
  const [importError, setImportError] = useState(null);
  const didFetch = useRef(canvaImportState?.hasImported ?? false);

  const canvaInt = integrations?.find((i) => i.platform === "canva");
  const isConnected = !!canvaInt;

  // After OAuth success, fetch browse data
  useEffect(() => {
    if (lastResult?.integration === "canva" && lastResult?.success && !didFetch.current) {
      didFetch.current = true;
      fetchBrowseData();
    }
  }, [lastResult]);

  // If already connected on mount (back-nav), fetch browse data
  useEffect(() => {
    if (isConnected && phase === "disconnected" && !didFetch.current) {
      didFetch.current = true;
      fetchBrowseData();
    }
  }, [isConnected]);

  const fetchBrowseData = async () => {
    setPhase("loading");
    setBrowseError(null);
    try {
      const res = await fetch("/api/brand-kit/canva-browse", { method: "POST" });
      const data = await res.json();
      if (data.error) {
        setBrowseError(data.error === "token_expired" ? "Session expired — please reconnect" : "Could not fetch Canva data");
        setPhase("disconnected");
        return;
      }
      setBrowseData(data);
      // Auto-select if single brand kit
      if (data.brandKits?.length === 1) setSelectedBrandKitId(data.brandKits[0].id);
      setPhase("selecting");
    } catch {
      setBrowseError("Failed to connect to Canva");
      setPhase("disconnected");
    }
  };

  const handleToggleDesign = (id) => {
    setSelectedDesignIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const handleSelectAllDesigns = () => {
    const maxDesigns = 10;
    const allIds = (browseData?.designs || []).slice(0, maxDesigns).map((d) => d.id);
    setSelectedDesignIds((prev) => prev.length === allIds.length ? [] : allIds);
  };

  const handleImport = async () => {
    setPhase("importing");
    setImportError(null);

    // Pass brand kit data to parent
    const selectedKit = browseData?.brandKits?.find((k) => k.id === selectedBrandKitId);
    if (selectedKit) {
      onCanvaData({ colors: selectedKit.colors, fonts: selectedKit.fonts, brandKitName: selectedKit.name });
    }

    // Export designs if any selected
    if (selectedDesignIds.length > 0) {
      try {
        const titles = {};
        browseData.designs.forEach((d) => { titles[d.id] = d.title; });
        const res = await fetch("/api/brand-kit/canva-export", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ designIds: selectedDesignIds, designTitles: titles }),
        });
        const data = await res.json();
        if (data.failed > 0) {
          setImportError(`${data.imported} imported, ${data.failed} failed`);
        }
      } catch {
        setImportError("Some designs failed to import");
      }
    }

    setPhase("done");
    onCanvaImportStateChange?.({ hasImported: true, importedDesignIds: selectedDesignIds, selectedBrandKitId });
  };

  const isLoading = connecting === "canva" || phase === "loading";
  const busy = isLoading || phase === "importing";

  return (
    <div>
      <button onClick={onBack} disabled={busy} className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
        &larr; Back
      </button>
      <div className="text-center">
        <Image src={INTEGRATIONS.canva.logo} alt="Canva" width={48} height={48} className="mx-auto mb-4 opacity-60" />
        <h1 className="text-2xl font-semibold text-ink mb-2">Connect Canva</h1>
        <p className="text-slate text-sm mb-6">
          {phase === "selecting" ? "Select the brand data and designs you'd like to import." :
           phase === "done" ? "Your Canva assets are ready to use." :
           "Import your designs, brand colors, and fonts from Canva."}
        </p>

        {phase === "done" ? (
          <DoneState importError={importError} onContinue={onContinue} />
        ) : (phase === "selecting" || phase === "importing") && browseData ? (
          <CanvaSelectionPanel
            brandKits={browseData.brandKits}
            designs={browseData.designs}
            selectedBrandKitId={selectedBrandKitId}
            selectedDesignIds={selectedDesignIds}
            onSelectBrandKit={setSelectedBrandKitId}
            onToggleDesign={handleToggleDesign}
            onSelectAllDesigns={handleSelectAllDesigns}
            onImport={handleImport}
            onSkip={onContinue}
            importing={phase === "importing"}
          />
        ) : (
          <ConnectActions
            isLoading={isLoading}
            oauthError={oauthError}
            browseError={browseError}
            onConnect={() => startOAuth(INTEGRATIONS.canva)}
            onSkip={onContinue}
          />
        )}
      </div>
    </div>
  );
}

function DoneState({ importError, onContinue }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-emerald-600 font-medium justify-center mb-4">
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        Canva connected
      </div>
      {importError && <p className="text-xs text-apricot">{importError}</p>}
      <button onClick={onContinue} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
        Continue
      </button>
    </div>
  );
}

function ConnectActions({ isLoading, oauthError, browseError, onConnect, onSkip }) {
  return (
    <div className="space-y-3">
      <button
        onClick={onConnect}
        disabled={isLoading}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
      >
        {isLoading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
        {isLoading ? "Connecting..." : "Connect Canva"}
      </button>
      {isLoading && !browseError && <p className="text-xs text-slate">Complete the login in the popup window</p>}
      {oauthError && <p className="text-xs text-apricot">{oauthError}</p>}
      {browseError && <p className="text-xs text-apricot">{browseError}</p>}
      <button onClick={onSkip} disabled={isLoading} className="w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
        Skip for now
      </button>
    </div>
  );
}
