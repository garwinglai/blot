/**
 * Lead Query Refinement API
 * POST /api/leads/refine - Refine a search query using Claude
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { refineLeadQuery } from "@/lib/ai";
import { meterForLLM } from "@/lib/billing/credits";
import { outOfCreditsResponse } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";

export async function POST(request) {
  try {
    // Authenticate user
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Paid LLM call — gate before running it.
    const gate = await outOfCreditsResponse(user.id, supabase);
    if (gate) return gate;

    // Parse request body
    const { query } = await request.json();

    if (!query || query.trim().length < 5) {
      return NextResponse.json(
        { error: "Query must be at least 5 characters" },
        { status: 400 }
      );
    }

    // Refine the query using Claude — metered (router reads the ALS store).
    const result = await runWithUsageMeter(
      meterForLLM({ userId: user.id, supabase }, "leads"),
      () => refineLeadQuery(query.trim()),
    );

    return NextResponse.json({
      original: query,
      refined: result.query,
      explanation: result.explanation,
      tooVague: result.tooVague,
    });
  } catch (error) {
    console.error("Refine API Error:", error);
    return NextResponse.json(
      { error: "Failed to refine query", details: error.message },
      { status: 500 }
    );
  }
}
