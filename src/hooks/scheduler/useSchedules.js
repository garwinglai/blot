"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * The owner's scheduled reports, plus the four things they can do to one.
 *
 * Every mutation revalidates rather than patching the cache by hand: the server
 * recomputes `next_run_at` on a retime or a reactivation, and that instant is the one
 * thing the list actually promises ("next: tomorrow 7:00 AM"). Guessing it here would
 * be the one field guaranteed to be wrong.
 */
export function useSchedules() {
  const { data, isLoading, error, mutate } = useSWR("/api/schedules", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 15000,
  });

  const send = async (url, method, body) => {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Something went wrong");
    await mutate();
    return json;
  };

  return {
    schedules: data?.schedules || [],
    loading: isLoading,
    error,
    createSchedule: (input) => send("/api/schedules", "POST", input),
    updateSchedule: (id, patch) => send(`/api/schedules/${id}`, "PATCH", patch),
    setActive: (id, isActive) => send(`/api/schedules/${id}`, "PATCH", { is_active: isActive }),
    deleteSchedule: (id) => send(`/api/schedules/${id}`, "DELETE"),
  };
}
