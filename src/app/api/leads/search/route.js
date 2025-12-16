import { getAuthUser } from "@/lib/utils/withAuth";
import { createWebset } from "@/services/exa";
import { NextResponse } from "next/server";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";

/**
 * Generate a short name from a search query
 * Extracts key terms and creates a concise label
 */
function generateSearchName(query) {
  // Common words to filter out
  const stopWords = new Set([
    "find", "me", "get", "list", "of", "the", "a", "an", "and", "or", "in", "at",
    "for", "to", "with", "that", "are", "is", "who", "which", "all", "any",
    "looking", "search", "want", "need", "companies", "company", "businesses",
  ]);

  // Extract meaningful words
  const words = query
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  // Take first 3-4 meaningful words
  const keyWords = words.slice(0, 4);

  if (keyWords.length === 0) {
    return query.slice(0, 25);
  }

  // Capitalize first letter of each word
  const name = keyWords
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return name.slice(0, 30);
}

/**
 * POST /api/leads/search - Create a new lead search
 */
export async function POST(request) {
  // Check rate limit before processing
  const exaLimit = checkDailyLimit("exa_searches");
  if (!exaLimit.allowed) {
    return NextResponse.json(
      {
        error: "Daily search limit reached",
        message: `Platform has used ${exaLimit.current} of ${exaLimit.limit} daily searches. Try again tomorrow.`,
      },
      { status: 429 }
    );
  }

  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { query, enrichments, count = 50, entityType = "company" } = await request.json();

    if (!query) {
      return NextResponse.json(
        { error: "Query is required" },
        { status: 400 }
      );
    }

    // Generate auto-name from query
    const autoName = generateSearchName(query);

    // Create Exa webset
    const webset = await createWebset({
      query,
      count,
      enrichments,
      entityType,
    });

    // Track Exa usage for rate limiting
    incrementUsage("exa_searches");

    // Save search to database with enrichment_ids mapping
    const { data: search, error: dbError } = await supabase
      .from("lead_searches")
      .insert({
        user_id: user.id,
        webset_id: webset.id,
        query,
        name: autoName,
        status: "running",
        enrichment_config: enrichments,
        enrichment_ids: webset.enrichmentConfigs, // Maps enrichmentId to config (in order)
        metadata: { entityType, count },
      })
      .select()
      .single();

    if (dbError) throw dbError;

    return NextResponse.json({ search, webset_id: webset.id });
  } catch (err) {
    console.error("Error creating lead search:", err);
    return NextResponse.json(
      { error: err.message || "Failed to create search" },
      { status: 500 }
    );
  }
}
