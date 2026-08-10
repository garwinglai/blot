/*
 * Copy a settled learning into campaign_knowledge — the de-identified table that
 * outlives the account and is readable across accounts.
 *
 * Called right after the product_learnings upsert, from the same crystallization.
 * Never throws: losing the cross-account copy must not cost the user their own
 * learning, which is the row that actually drives their next plan.
 */
import { campaignKnowledgeRow } from "@/lib/knowledge/campaignKnowledgeRow";

/** Business and product names, so redactBrand can strip them from free text. */
async function brandTermsFor(adminClient, userId) {
  const [{ data: biz }, { data: products }] = await Promise.all([
    adminClient.from("business_profiles").select("business_name").eq("user_id", userId).limit(1).maybeSingle(),
    adminClient.from("products").select("name").eq("user_id", userId).limit(50),
  ]);
  return [biz?.business_name, ...(products || []).map((p) => p.name)].filter(Boolean);
}

export async function writeCampaignKnowledge(adminClient, { userId, plan, learning }) {
  try {
    // Cheap pre-check before two extra queries — most calls are mid-flight
    // provisional writes, which never qualify.
    if (!plan?.id || !learning?.blot_assessment) return;

    const [brandTerms, { data: decisions }] = await Promise.all([
      brandTermsFor(adminClient, userId),
      adminClient
        .from("decision_log")
        .select("action_type, recommendation, outcome")
        .eq("user_id", userId)
        .eq("campaign_id", plan.campaign_id)
        .order("created_at", { ascending: true })
        .limit(50),
    ]);

    const row = campaignKnowledgeRow({ learning, plan, brandTerms, decisions: decisions || [] });
    if (!row) return;

    const { error } = await adminClient
      .from("campaign_knowledge")
      .upsert(row, { onConflict: "source_plan_id" });

    if (error) console.error("[campaign_knowledge] write failed:", error.message);
  } catch (e) {
    console.error("[campaign_knowledge] write failed:", e.message);
  }
}
