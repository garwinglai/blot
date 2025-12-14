"use client";

import { useState } from "react";

/**
 * Hook to manage query refinement state and logic
 * Handles API calls, typewriter effect coordination, and refinement feedback
 */
export function useQueryRefinement(query, setQuery) {
  const [isRefining, setIsRefining] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [refinementNote, setRefinementNote] = useState(null);
  const [refinementError, setRefinementError] = useState(null);
  const [typewriterText, setTypewriterText] = useState(null);
  const [isTypewriting, setIsTypewriting] = useState(false);

  // Shared API call logic
  const callRefineAPI = async () => {
    const res = await fetch("/api/leads/refine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.trim() }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data;
  };

  // Validate query (used by Next button) - returns true if valid
  const validateQuery = async () => {
    if (!query.trim()) return false;

    setIsValidating(true);
    setRefinementNote(null);
    setRefinementError(null);

    try {
      const data = await callRefineAPI();

      if (data.tooVague) {
        setRefinementError(`"${query.trim()}" is too vague. See the examples below for better ideas.`);
        setQuery("");
        return false;
      }

      return true;
    } catch (err) {
      throw err;
    } finally {
      setIsValidating(false);
    }
  };

  // Full refinement with typewriter effect (used by Optimise button)
  const handleRefine = async () => {
    if (!query.trim()) return;

    setIsRefining(true);
    setRefinementNote(null);
    setRefinementError(null);

    try {
      const data = await callRefineAPI();

      if (data.tooVague) {
        setRefinementError(`"${query.trim()}" is too vague. See the examples below for better ideas.`);
        setQuery("");
        return;
      }

      if (data.original !== data.refined) {
        setQuery("");
        setTypewriterText(data.refined);
        setIsTypewriting(true);

        const typewriterDuration = data.refined.length * 25 + 100;
        setTimeout(() => {
          setIsTypewriting(false);
          setTypewriterText(null);
          setRefinementNote(data.explanation);
        }, typewriterDuration);
      } else {
        setRefinementNote("Your query looks good as-is!");
      }
    } catch (err) {
      throw err;
    } finally {
      setIsRefining(false);
    }
  };

  const clearRefinement = () => {
    setRefinementNote(null);
    setRefinementError(null);
  };

  return {
    isRefining,
    isValidating,
    refinementNote,
    refinementError,
    typewriterText,
    isTypewriting,
    handleRefine,
    validateQuery,
    clearRefinement,
  };
}
