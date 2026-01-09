import { getAuthUser } from "@/lib/utils/withAuth";
import { searchAndExtract } from "@/services/firecrawl";
import { NextResponse } from "next/server";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { generateSearchName, transformFirecrawlLead } from "@/lib/utils/leadTransform";

/**
 * POST /api/leads/search - Create a new lead search
 */
export async function POST(request) {
  // Check rate limit before processing
  const searchLimit = checkDailyLimit("lead_searches");
  if (!searchLimit.allowed) {
    return NextResponse.json(
      {
        error: "Daily search limit reached",
        message: `Platform has used ${searchLimit.current} of ${searchLimit.limit} daily searches. Try again tomorrow.`,
      },
      { status: 429 }
    );
  }

  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { query, enrichments, count = 25 } = await request.json();

    if (!query) {
      return NextResponse.json(
        { error: "Query is required" },
        { status: 400 }
      );
    }

    // Generate auto-name from query
    const autoName = generateSearchName(query);

    // Create search record first (status: running)
    const { data: search, error: dbError } = await supabase
      .from("lead_searches")
      .insert({
        user_id: user.id,
        query,
        name: autoName,
        status: "running",
        enrichment_config: enrichments,
        metadata: { count, provider: "exa+firecrawl" },
      })
      .select()
      .single();

    if (dbError) throw dbError;

    // Track usage for rate limiting
    incrementUsage("lead_searches");

    // Perform Firecrawl search + extraction
    // This is synchronous - we wait for results
    const { leads: extractedLeads, stats } = await searchAndExtract({
      query,
      count,
      enrichments,
    });

    // Get enrichment keys for transformation
    const enrichmentKeys = enrichments.map((e) => e.key || e);

    // Transform to lead records
    const leadRecords = extractedLeads.map((item) =>
      transformFirecrawlLead(item, user.id, search.id, enrichmentKeys)
    );

    // Insert leads to database
    if (leadRecords.length > 0) {
      const { error: insertError } = await supabase
        .from("leads")
        .insert(leadRecords);

      if (insertError) {
        console.error("Error inserting leads:", insertError);
      }
    }

    // Update search status to completed
    const { error: updateError } = await supabase
      .from("lead_searches")
      .update({
        status: "completed",
        result_count: leadRecords.length,
        completed_at: new Date().toISOString(),
        metadata: {
          count,
          provider: "exa+firecrawl",
          stats,
        },
      })
      .eq("id", search.id);

    if (updateError) {
      console.error("Error updating search status:", updateError);
    }

    // Return completed search with leads count
    return NextResponse.json({
      search: {
        ...search,
        status: "completed",
        result_count: leadRecords.length,
      },
      stats,
    });
  } catch (err) {
    console.error("Error creating lead search:", err);

    // If we created a search record, mark it as failed
    // (we don't have the search.id here if insert failed)

    return NextResponse.json(
      { error: err.message || "Failed to create search" },
      { status: 500 }
    );
  }
}
