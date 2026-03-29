import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

export function useCampaignsHealth(campaignIds) {
  const key = campaignIds?.length
    ? `/api/campaigns/health?ids=${campaignIds.join(",")}`
    : null;

  const { data, error, isLoading } = useSWR(key, fetcher);

  return {
    healthMap: data?.health || {},
    isLoading,
    error,
  };
}
