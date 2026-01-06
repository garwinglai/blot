import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * GET /api/ads/[id]/layers
 * Get all layers for an ad
 */
export async function GET(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { id } = await params;

    // Verify ad ownership
    const { data: ad } = await supabase
      .from("generated_ads")
      .select("id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (!ad) {
      return NextResponse.json({ error: "Ad not found" }, { status: 404 });
    }

    const { data: layers, error: fetchError } = await supabase
      .from("ad_layers")
      .select("*")
      .eq("ad_id", id)
      .order("layer_order", { ascending: true });

    if (fetchError) throw fetchError;

    // Add 'type' field for frontend compatibility (derived from layer_type)
    const layersWithType = layers.map(layer => ({
      ...layer,
      type: layer.layer_type === "text" ? "text" : "image",
    }));

    return NextResponse.json({ layers: layersWithType });
  } catch (err) {
    console.error("Error fetching layers:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch layers" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/ads/[id]/layers
 * Update multiple layers (for reordering, bulk updates)
 */
export async function PATCH(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { id } = await params;
    const { layers } = await request.json();

    // Verify ad ownership
    const { data: ad } = await supabase
      .from("generated_ads")
      .select("id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (!ad) {
      return NextResponse.json({ error: "Ad not found" }, { status: 404 });
    }

    // Update each layer - build update object dynamically
    const updates = layers.map((layer) => {
      const updateData = {
        updated_at: new Date().toISOString(),
      };

      // Only include fields that are present in the update
      if (layer.layer_order !== undefined) updateData.layer_order = layer.layer_order;
      if (layer.is_visible !== undefined) updateData.is_visible = layer.is_visible;
      if (layer.opacity !== undefined) updateData.opacity = layer.opacity;
      if (layer.transform !== undefined) updateData.transform = layer.transform;
      if (layer.content !== undefined) updateData.content = layer.content;
      if (layer.style !== undefined) updateData.style = layer.style;
      if (layer.name !== undefined) updateData.name = layer.name;

      return supabase
        .from("ad_layers")
        .update(updateData)
        .eq("id", layer.id)
        .eq("ad_id", id);
    });

    await Promise.all(updates);

    // Fetch updated layers
    const { data: updatedLayers } = await supabase
      .from("ad_layers")
      .select("*")
      .eq("ad_id", id)
      .order("layer_order", { ascending: true });

    // Add 'type' field for frontend compatibility
    const layersWithType = updatedLayers.map(layer => ({
      ...layer,
      type: layer.layer_type === "text" ? "text" : "image",
    }));

    return NextResponse.json({ layers: layersWithType });
  } catch (err) {
    console.error("Error updating layers:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update layers" },
      { status: 500 }
    );
  }
}
