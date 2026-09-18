import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";

/**
 * Meta's audience estimate for a targeting spec that has no ad set yet — the
 * number Ads Manager shows beside the form while you are still building it.
 *
 * ⚠️ THIS IS AUDIENCE SIZE, NOT RESULTS. The account edge returns monthly-active
 * bounds (`estimate_mau_lower_bound` / `_upper_bound`) and a daily figure. Ads
 * Manager's "estimated daily results" is not on the public API, so anything
 * claiming to be Meta's forecast of leads would be ours wearing Meta's name.
 * What Blot expects per day is computed from the plan and labelled as Blot's.
 *
 * `estimate_ready` false means Meta is still computing: the caller shows the
 * bounds it did return and says they are settling, rather than a zero.
 *
 * Returns null on any failure — an estimate is a nicety and must never block
 * the page it sits beside.
 */
export async function getAccountDeliveryEstimate(accessToken, adAccountId, { optimizationGoal, targetingSpec }) {
  if (!accessToken || !adAccountId || !targetingSpec) return null;
  const client = createMetaClient(accessToken);
  try {
    const response = await client.request(`/${normalizeAdAccountId(adAccountId)}/delivery_estimate`, {
      params: {
        optimization_goal: optimizationGoal || "OFFSITE_CONVERSIONS",
        targeting_spec: JSON.stringify(targetingSpec),
      },
    });
    const row = response.data?.[0];
    if (!row) return null;
    return {
      ready: row.estimate_ready !== false,
      dau: row.estimate_dau ?? null,
      mauLower: row.estimate_mau_lower_bound ?? null,
      mauUpper: row.estimate_mau_upper_bound ?? null,
    };
  } catch (err) {
    console.warn("[Meta] delivery estimate failed:", err.message);
    return null;
  }
}
