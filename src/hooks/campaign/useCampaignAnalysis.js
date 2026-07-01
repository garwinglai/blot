import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Fetch a single past analysis's read (headline + body + chart signals) on demand for the report's
 * history dropdown. Pass a null analysisId to skip the fetch — the caller uses the live latest
 * health instead. `analysis` comes back in the same shape as useCampaignHealth's `health`.
 */
export function useCampaignAnalysis(analysisId) {
  const { data, error, isLoading } = useSWR(
    analysisId ? `/api/campaigns/analysis/${analysisId}` : null,
    fetcher,
  );
  return {
    analysis: data?.analysis || null,
    isLoading: !!analysisId && isLoading,
    error,
  };
}
