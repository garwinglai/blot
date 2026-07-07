/**
 * GET /api/prior-knowledge?product_id=…&objective=…
 *
 * Returns this product's curated prior knowledge (buildPriorKnowledge) for the
 * plan brief's disclosure — the SAME read-back the strategist saw. Always current
 * (recomputed on read), so the brief reflects the latest completed campaigns.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { fetchPriorKnowledgeForProduct } from "@/services/analysis/fetchPriorKnowledge";

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("product_id");
    const objective = searchParams.get("objective");
    if (!productId) {
      return NextResponse.json({ prior_learnings: null });
    }

    const priorLearnings = await fetchPriorKnowledgeForProduct({
      adminClient: supabase, // user-scoped client; product_learnings is the user's own rows
      userId: user.id,
      productId,
      objective: objective || null,
    });

    return NextResponse.json({ prior_learnings: priorLearnings || null });
  } catch (err) {
    console.error("[api/prior-knowledge]", err.message);
    return NextResponse.json({ prior_learnings: null });
  }
}
