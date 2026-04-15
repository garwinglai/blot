import useSWR from "swr";

async function fetchCampaigns() {
  const res = await fetch("/api/campaigns");
  if (!res.ok) throw new Error("Failed to fetch campaigns");
  const data = await res.json();
  return data.campaigns || [];
}

export function useCampaigns() {
  const { data, error, isLoading, mutate } = useSWR("campaigns-list", fetchCampaigns);
  return { campaigns: data || [], error, isLoading, mutate };
}
