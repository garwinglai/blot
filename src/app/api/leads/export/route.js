import { getAuthUser } from "@/lib/utils/withAuth";
import { NextResponse } from "next/server";
import { getShortLabel } from "@/data/leadEnrichments";

/**
 * GET /api/leads/export - Export leads as CSV
 * Only exports the enrichment columns that are visible in the UI
 */
export async function GET(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const searchId = searchParams.get("search_id");

  if (!searchId) {
    return NextResponse.json({ error: "search_id is required" }, { status: 400 });
  }

  try {
    // Get search config for enrichment columns
    const { data: search, error: searchError } = await supabase
      .from("lead_searches")
      .select("enrichment_config, name, query")
      .eq("id", searchId)
      .eq("user_id", user.id)
      .single();

    if (searchError || !search) {
      return NextResponse.json({ error: "Search not found" }, { status: 404 });
    }

    const enrichmentConfig = search.enrichment_config;

    if (!enrichmentConfig?.length) {
      return NextResponse.json({ error: "No columns configured for this search" }, { status: 400 });
    }

    // Get leads for this search
    const { data: leads, error: leadsError } = await supabase
      .from("leads")
      .select("*")
      .eq("search_id", searchId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (leadsError) throw leadsError;

    if (!leads || leads.length === 0) {
      return NextResponse.json({ error: "No leads to export" }, { status: 404 });
    }

    // Build headers: Company first, then enrichment columns
    const headers = ["Company", ...enrichmentConfig.map((e) => e.label || getShortLabel(e.description))];
    const csvRows = [headers.join(",")];

    // Build rows - enrichments stored directly as enrichments[key] = value
    leads.forEach((lead) => {
      const row = [
        escapeCSV(lead.title || ""),
        ...enrichmentConfig.map((config) => {
          const value = lead.enrichments?.[config.key] || lead[config.key] || "";
          return escapeCSV(String(value));
        })
      ];
      csvRows.push(row.join(","));
    });

    const csv = csvRows.join("\n");

    // Use search name or query for filename
    const filename = (search.name || search.query || "leads")
      .slice(0, 30)
      .replace(/[^a-zA-Z0-9]/g, "_");

    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="${filename}.csv"`,
      },
    });
  } catch (err) {
    console.error("Error exporting leads:", err);
    return NextResponse.json(
      { error: "Failed to export leads" },
      { status: 500 }
    );
  }
}

/**
 * Escape value for CSV
 */
function escapeCSV(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
