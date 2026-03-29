"use client";

import { useRef } from "react";
import useSWR from "swr";

const fetchGettingStarted = async () => {
  const res = await fetch("/api/getting-started");
  if (!res.ok) return { visible: false };
  return res.json();
};

export function useGettingStarted() {
  // Track whether Meta polling is needed via ref (updated after each render)
  const needsMetaPollRef = useRef(false);

  const { data, isLoading, mutate } = useSWR(
    "getting-started",
    fetchGettingStarted,
    {
      revalidateOnFocus: true,
      dedupingInterval: 30000,
      refreshInterval: needsMetaPollRef.current ? 5000 : 0,
    }
  );

  // Update ref for next render — polls while checklist visible and Meta not connected
  needsMetaPollRef.current = !!data?.visible && !data?.dismissed && !data?.items?.meta_connected;

  const checklist = data || { visible: false };
  const isChecklistVisible = checklist.visible && !checklist.dismissed && !checklist.completed_at;

  const dismissChecklist = async () => {
    mutate({ ...checklist, visible: false, dismissed: true }, false);
    await fetch("/api/getting-started", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dismissed: true }),
    });
  };

  const markItemComplete = async (key) => {
    const updated = {
      ...checklist,
      items: { ...checklist.items, [key]: true },
    };
    mutate(updated, false);
    await fetch("/api/getting-started", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [key]: true }),
    });
  };

  return {
    checklist,
    isChecklistVisible,
    isLoading,
    dismissChecklist,
    markItemComplete,
    refetch: mutate,
  };
}
