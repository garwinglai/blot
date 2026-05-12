"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Read + write the user's account-level campaign defaults (geo, pixel,
 * audience) stored in business_profiles.campaign_defaults JSONB.
 *
 * Mirrors the same JSONB the strategist intake "Save as default" checkbox
 * writes to, so a default set here is honored by future strategist flows
 * exactly the same as one set inline during intake.
 *
 * setSection(section, value): pass value=null to clear a section.
 */
export function useCampaignDefaults() {
  const { data, isLoading, error, mutate } = useSWR(
    "/api/settings/campaign-defaults",
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30000 }
  );

  const defaults = data?.defaults || {};

  const setSection = async (section, value) => {
    const next = value === null
      ? Object.fromEntries(Object.entries(defaults).filter(([k]) => k !== section))
      : { ...defaults, [section]: value };
    mutate({ defaults: next }, false);

    const res = await fetch("/api/settings/campaign-defaults", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section, value }),
    });
    if (!res.ok) {
      mutate();
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error || "Could not save default");
    }
    mutate();
  };

  return {
    defaults,
    geo: defaults.geo || null,
    pixel: defaults.pixel || null,
    audience: defaults.audience || null,
    loading: isLoading,
    error,
    setSection,
  };
}
