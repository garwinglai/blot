"use client";

import { useEffect, useRef } from "react";
import useSWR from "swr";

const fetcher = async (url) => {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load what Blot knows");
  return data;
};

/**
 * What Blot knows about the business (business_facts), with the deep read's status.
 *
 * Polls while the read of their site is running, so the brand kit fills in by itself. A site
 * that was never read (an account from before the read existed, or one just re-imported) starts
 * its read once, from here.
 */
export function useBusinessFacts() {
  const { data, error, isLoading, mutate } = useSWR("/api/brand-kit/facts", fetcher, {
    revalidateOnFocus: false,
    refreshInterval: (latest) => (latest?.status === "reading" ? 4000 : 0),
  });
  const started = useRef(false);

  const startRead = async () => {
    await fetch("/api/brand-kit/facts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ read: true }) });
    mutate((d) => ({ ...(d || {}), status: "reading" }), { revalidate: false });
  };

  useEffect(() => {
    if (!data || started.current) return;
    if (data.status == null && data.has_site) {
      started.current = true;
      startRead();
    }
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const addFact = async (kind, text) => {
    const res = await fetch("/api/brand-kit/facts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text }) });
    if (res.ok) mutate();
  };
  const editFact = async (id, text) => {
    mutate((d) => ({ ...d, facts: d.facts.map((f) => (f.id === id ? { ...f, text } : f)) }), { revalidate: false });
    await fetch(`/api/brand-kit/facts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  };
  const removeFact = async (id) => {
    mutate((d) => ({ ...d, facts: d.facts.filter((f) => f.id !== id) }), { revalidate: false });
    await fetch(`/api/brand-kit/facts/${id}`, { method: "DELETE" });
  };

  return {
    facts: data?.facts || [], status: data?.status ?? null, hasSite: Boolean(data?.has_site),
    loading: isLoading, error, startRead, addFact, editFact, removeFact,
  };
}
