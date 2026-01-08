"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { motion, AnimatePresence } from "framer-motion";
import { CenteredLayout } from "@/components/layout";
import { GradientTile } from "@/components/ui";
import { useLeads } from "@/hooks";
import { LeadsEmptyState } from "./LeadsEmptyState";
import { LeadsSearchForm } from "../LeadsSearchForm";
import { SearchSelector } from "./SearchSelector";
import { SearchHeader } from "./SearchHeader";
import { LeadsTable } from "../LeadsTable";

export function LeadsPage() {
  const { mutate: globalMutate } = useSWRConfig();
  const [selectedSearchId, setSelectedSearchId] = useState(null);
  const [isSearching, setIsSearching] = useState(false);

  const { leads, searches, isLoading, mutate } = useLeads();

  // Don't render anything below header until initial data is loaded
  const isInitialLoad = isLoading && searches.length === 0;

  // Auto-select first completed search if none selected
  const effectiveSearchId = selectedSearchId || searches.find((s) => s.status === "completed")?.id || null;

  // Filter leads for the effective search (always filter by search_id for correct columns)
  const filteredLeads = effectiveSearchId
    ? leads.filter((l) => l.search_id === effectiveSearchId)
    : [];

  // Get the current search config for columns
  const currentSearch = searches.find((s) => s.id === effectiveSearchId) || null;

  const handleSearchStart = () => {
    setIsSearching(true);
  };

  const handleSearchCreated = () => {
    mutate();
  };

  const handleSearchComplete = async (searchId) => {
    setIsSearching(false);

    // Small delay to ensure backend has fully processed all leads
    await new Promise((resolve) => setTimeout(resolve, 300));

    // Force revalidation - fetch new data FIRST before switching views
    await mutate();

    // Also revalidate any filtered/specific leads queries
    await globalMutate(
      (key) => typeof key === "string" && key.startsWith("/api/leads"),
      undefined,
      { revalidate: true }
    );

    // THEN select the new search (data is now available in cache)
    if (searchId) {
      setSelectedSearchId(searchId);
    }
  };

  return (
    <CenteredLayout>
      <div className="py-8">
        {/* Header */}
        <header className="mb-8">
          <h1 className="text-3xl font-semibold text-ink mb-2">Leads</h1>
          <p className="text-slate">
            Easily get lists of enriched leads data just by asking Blot.
          </p>
        </header>

        {/* Wait for initial data load before showing content */}
        {!isInitialLoad && (
          <>
            {/* Inline Search Form - includes progress state */}
            <div className="mb-8">
              <LeadsSearchForm
                onSearchStart={handleSearchStart}
                onSearchCreated={handleSearchCreated}
                onSearchComplete={handleSearchComplete}
                showGlow={!effectiveSearchId && !isSearching}
              />
            </div>

            {/* Main Content */}
            <div>
              <h2 className="text-sm font-medium text-slate uppercase tracking-wide mb-3">
                Your Leads Lists
              </h2>

              {/* Search selector dropdown - only show if multiple completed searches */}
              {searches.filter((s) => s.status === "completed").length > 1 && (
                <SearchSelector
                  searches={searches.filter((s) => s.status === "completed")}
                  selectedSearchId={effectiveSearchId}
                  onSelectSearch={setSelectedSearchId}
                />
              )}

              <GradientTile className="overflow-hidden" plain={filteredLeads.length === 0}>
                <AnimatePresence mode="wait">
                  {filteredLeads.length > 0 && currentSearch ? (
                    <motion.div
                      key={effectiveSearchId}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      {/* Search info header inside tile */}
                      <SearchHeader
                        search={currentSearch}
                        mutate={mutate}
                      />
                      <LeadsTable
                        leads={filteredLeads}
                        search={currentSearch}
                        selectedSearchId={effectiveSearchId}
                        mutate={mutate}
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <LeadsEmptyState />
                    </motion.div>
                  )}
                </AnimatePresence>
              </GradientTile>
            </div>
          </>
        )}
      </div>
    </CenteredLayout>
  );
}
