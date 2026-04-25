import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * GET /api/product-learnings?product_id=<uuid>
 *
 * Returns the user's completed product_learnings rows for a given product.
 * Used by the intake budget step (BudgetImpactSimulator) to surface the user's
 * historical CPA beside the break-even verdict, so the budget decision reflects
 * their real performance — not just industry benchmarks.
 *
 * Filters to completed / early-stop assessments only. Same filter as the
 * plan-generation path in bulkIntakeController.
 */
// product_id must be a UUID — manually-entered intake products can surface a
// shopify_product_id-style string (e.g. "manual-1776316951405") which would
// blow up the Postgres UUID cast with a 500. Treat those as "no learnings."
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const productId = searchParams.get("product_id");
  if (!productId || !UUID_PATTERN.test(productId)) {
    return NextResponse.json({ learnings: [] });
  }

  const { data: learnings, error: fetchError } = await supabase
    .from("product_learnings")
    .select("campaign_number, winning_angles, losing_angles, audience_insights, actual_metrics, variance, blot_assessment, objective, created_at")
    .eq("user_id", user.id)
    .eq("product_id", productId)
    .in("blot_assessment", ["complete", "complete_early_stop"])
    .order("created_at", { ascending: false })
    .limit(5);

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  return NextResponse.json({ learnings: learnings || [] });
}
