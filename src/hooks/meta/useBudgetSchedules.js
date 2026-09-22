import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * The budget increases already booked on one live campaign or ad set (Meta's "high demand
 * periods").
 *
 * ⚠️ NULL KEY WHEN THERE IS NOTHING TO ASK ABOUT. SWR treats a null key as "do not fetch",
 * which is what keeps a draft — where no Meta object exists yet — from firing a request that
 * could only 400. The Setup tab is the only caller with a real id.
 *
 * ⚠️ THEY DO NOT COME FROM plan_data, AND THAT IS THE POINT. Periods booked in Ads Manager,
 * or on a campaign Blot imported, exist only on Meta. Reading the local list instead would
 * report "none scheduled" over a campaign that triples its budget on Friday.
 */
export function budgetSchedulesKey(entityId) {
  return entityId ? `/api/ads/meta/budget-schedules?entityId=${encodeURIComponent(entityId)}` : null;
}

export function useBudgetSchedules(entityId) {
  const { data, error, isLoading, mutate } = useSWR(budgetSchedulesKey(entityId), fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  });
  return {
    schedules: data?.schedules || [],
    isLoading,
    error: data?.error || error?.message || null,
    mutate,
  };
}
