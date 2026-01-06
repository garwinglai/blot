import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * POST /api/ads/[id]/layers/init
 * Initialize the editor with a single base image layer
 * (Replaces the old decomposition flow)
 */
export async function POST(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { id } = await params;

    // Get the ad
    const { data: ad, error: fetchError } = await supabase
      .from("generated_ads")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !ad) {
      return NextResponse.json({ error: "Ad not found" }, { status: 404 });
    }

    if (!ad.image_url) {
      return NextResponse.json({ error: "Ad has no image" }, { status: 400 });
    }

    // Check if layers already exist
    const { data: existingLayers } = await supabase
      .from("ad_layers")
      .select("id")
      .eq("ad_id", id);

    if (existingLayers?.length > 0) {
      // Layers already exist, fetch and return them
      const { data: layers } = await supabase
        .from("ad_layers")
        .select("*")
        .eq("ad_id", id)
        .order("layer_order", { ascending: true });

      // Add 'type' field for frontend compatibility
      const layersWithType = layers.map(layer => ({
        ...layer,
        type: layer.layer_type === "text" ? "text" : "image",
      }));

      return NextResponse.json({ layers: layersWithType });
    }

    // Create single base image layer
    // Note: layer_type must be 'background', 'foreground', or 'text' (DB constraint)
    const baseLayer = {
      ad_id: id,
      layer_order: 0,
      name: "Base Image",
      image_url: ad.image_url,
      layer_type: "background", // Using 'background' as it's allowed by the DB constraint
      is_visible: true,
      opacity: 1,
      transform: {
        x: 0,
        y: 0,
        width: ad.image_width || 1024,
        height: ad.image_height || 768,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    };

    const { data: insertedLayers, error: insertError } = await supabase
      .from("ad_layers")
      .insert([baseLayer])
      .select();

    if (insertError) throw insertError;

    // Update ad status
    await supabase
      .from("generated_ads")
      .update({ status: "editing" })
      .eq("id", id);

    // Add 'type' field for frontend compatibility (derived from layer_type)
    const layersWithType = insertedLayers.map(layer => ({
      ...layer,
      type: layer.layer_type === "text" ? "text" : "image",
    }));

    return NextResponse.json({ layers: layersWithType });
  } catch (err) {
    console.error("Error initializing layers:", err);
    return NextResponse.json(
      { error: err.message || "Failed to initialize layers" },
      { status: 500 }
    );
  }
}
