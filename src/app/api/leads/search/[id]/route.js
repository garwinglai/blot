import { getAuthUser } from "@/lib/utils/withAuth";
import { getWebset, getWebsetItems, deleteWebset, cancelWebset } from "@/services/exa";
import { NextResponse } from "next/server";

/**
 * GET /api/leads/search/[id] - Get search status and poll for completion
 */
export async function GET(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;

  try {
    // Get search from DB
    const { data: search, error: searchError } = await supabase
      .from("lead_searches")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (searchError || !search) {
      return NextResponse.json({ error: "Search not found" }, { status: 404 });
    }

    // If already completed or failed, return cached data
    if (search.status === "completed" || search.status === "failed") {
      const { data: leads } = await supabase
        .from("leads")
        .select("*")
        .eq("search_id", id)
        .order("created_at", { ascending: false });

      return NextResponse.json({ search, leads: leads || [] });
    }

    // Poll Exa for status
    const webset = await getWebset(search.webset_id);

    // If still running, return current status
    if (webset.status === "running") {
      return NextResponse.json({
        search,
        exa_status: webset.status,
        progress: webset.progress || null,
      });
    }

    // If idle (complete), fetch items and save
    if (webset.status === "idle") {
      const items = await getWebsetItems(search.webset_id);

      // Transform leads - store enrichments as object keyed by enrichmentId
      const leads = items.map((item) => {
        const enrichmentsArr = item.enrichments || [];

        // Convert array to object keyed by enrichmentId for reliable lookup
        const enrichmentsObj = {};
        for (const e of enrichmentsArr) {
          enrichmentsObj[e.enrichmentId] = {
            format: e.format,
            result: e.result,
            status: e.status,
            reasoning: e.reasoning, // Useful for debugging/display
          };
        }

        // Extract common fields for easy querying (find by format)
        const emailEnrichment = enrichmentsArr.find((e) => e.format === "email");
        const phoneEnrichment = enrichmentsArr.find((e) => e.format === "phone");
        const websiteEnrichment = enrichmentsArr.find(
          (e) => e.format === "url" && e.enrichmentId !== enrichmentsArr.find((x) => x.format === "url" && x.result?.[0]?.includes("linkedin"))?.enrichmentId
        );

        return {
          user_id: user.id,
          search_id: id,
          exa_item_id: item.id,
          url: item.url || websiteEnrichment?.result?.[0] || null,
          title: item.title || "Unknown Company",
          email: emailEnrichment?.result?.[0] || null,
          phone: phoneEnrichment?.result?.[0] || null,
          enrichments: enrichmentsObj, // Object keyed by enrichmentId
          verified: item.verified || false,
        };
      });

      if (leads.length > 0) {
        const { error: insertError } = await supabase.from("leads").insert(leads);
        if (insertError) {
          console.error("Error inserting leads:", insertError);
        }
      }

      // Update search status
      const { error: updateError } = await supabase
        .from("lead_searches")
        .update({
          status: "completed",
          result_count: leads.length,
          completed_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (updateError) {
        console.error("Error updating search status:", updateError);
      }

      return NextResponse.json({
        search: {
          ...search,
          status: "completed",
          result_count: leads.length,
        },
        leads,
      });
    }

    // Handle failed status
    if (webset.status === "failed") {
      await supabase
        .from("lead_searches")
        .update({ status: "failed" })
        .eq("id", id);

      return NextResponse.json({
        search: { ...search, status: "failed" },
        error: "Search failed",
      });
    }

    return NextResponse.json({ search, exa_status: webset.status });
  } catch (err) {
    console.error("Error polling search:", err);
    return NextResponse.json(
      { error: err.message || "Failed to poll search" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/leads/search/[id] - Update search (rename)
 */
export async function PATCH(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;
  const { name } = await request.json();

  try {
    const { data, error: updateError } = await supabase
      .from("lead_searches")
      .update({ name })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({ search: data });
  } catch (err) {
    console.error("Error updating search:", err);
    return NextResponse.json(
      { error: "Failed to update search" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/leads/search/[id] - Delete a search and all its leads
 */
export async function DELETE(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;

  try {
    // Get search to verify ownership and get webset_id
    const { data: search, error: searchError } = await supabase
      .from("lead_searches")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (searchError || !search) {
      return NextResponse.json({ error: "Search not found" }, { status: 404 });
    }

    // Cancel/delete from Exa if still running
    if (search.status === "running" && search.webset_id) {
      try {
        await cancelWebset(search.webset_id);
      } catch (e) {
        console.warn("Could not cancel webset:", e.message);
      }
    }

    // Try to delete webset from Exa
    if (search.webset_id) {
      try {
        await deleteWebset(search.webset_id);
      } catch (e) {
        console.warn("Could not delete webset:", e.message);
      }
    }

    // Delete from DB (leads will cascade delete due to ON DELETE CASCADE)
    const { error: deleteError } = await supabase
      .from("lead_searches")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error deleting search:", err);
    return NextResponse.json(
      { error: "Failed to delete search" },
      { status: 500 }
    );
  }
}
