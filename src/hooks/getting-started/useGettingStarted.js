"use client";

import useSWR from "swr";

const fetchGettingStarted = async () => {
  const res = await fetch("/api/getting-started");
  if (!res.ok) return { visible: false };
  return res.json();
};

export function useGettingStarted() {
  const { data, isLoading, mutate } = useSWR(
    "getting-started",
    fetchGettingStarted,
    {
      revalidateOnFocus: true,
      dedupingInterval: 30000,
      // Fallback poll while the checklist is visible and Meta isn't connected
      // yet. Function form so SWR re-evaluates it with the latest data each
      // cycle — a ref can't work here because mutating it never re-renders,
      // so SWR would keep the stale interval it captured on first render.
      refreshInterval: (latest) =>
        latest?.visible && !latest?.dismissed && !latest?.items?.meta_connected ? 5000 : 0,
    }
  );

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
