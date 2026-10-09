import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

export function useCampaignHealth(campaignId) {
  const { data, error, isLoading, mutate } = useSWR(
    campaignId ? `/api/campaigns/health?ids=${campaignId}` : null,
    fetcher,
  );

  const campaignData = data?.health?.[campaignId] || {};

  return {
    health: campaignData.signals ? { ...campaignData, compositeHealth: campaignData.compositeHealth } : null,
    compositeHealth: campaignData.compositeHealth || "unknown",
    diagnoses: campaignData.diagnoses || [],
    actions: campaignData.actions || [],
    dismissed: campaignData.dismissed || [],
    evaluations: campaignData.evaluations || [],
    ledger: campaignData.ledger || [],
    ledgerDismissed: campaignData.ledgerDismissed || [],
    completed: campaignData.completed || [],
    ledgerCompleted: campaignData.ledgerCompleted || [],
    analysisHistory: campaignData.analysisHistory || [],
    morningChecks: campaignData.morningChecks || [],
    isLoading,
    error,
    mutate,
  };
}
