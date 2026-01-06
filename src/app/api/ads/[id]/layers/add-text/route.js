import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * POST /api/ads/[id]/layers/add-text
 * Add a text layer to an ad
 */
export async function POST(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id: adId } = await params;

  try {
    const {
      content = "New Text",
      x = 100,
      y = 100,
      width,
      style = {},
    } = await request.json();

    // Verify ad belongs to user
    const { data: ad, error: adError } = await supabase
      .from("generated_ads")
      .select("id, user_id, image_width, image_height")
      .eq("id", adId)
      .eq("user_id", user.id)
      .single();

    if (adError || !ad) {
      return NextResponse.json({ error: "Ad not found" }, { status: 404 });
    }

    // Get the next layer order
    const { data: existingLayers } = await supabase
      .from("ad_layers")
      .select("layer_order")
      .eq("ad_id", adId)
      .order("layer_order", { ascending: false })
      .limit(1);

    const nextOrder = (existingLayers?.[0]?.layer_order ?? -1) + 1;

    // Default style values
    const defaultStyle = {
      fontSize: 32,
      fontFamily: "Inter, sans-serif",
      fontWeight: "600",
      fill: "#1a1a1a",
      align: "left",
      lineHeight: 1.2,
      ...style,
    };

    // Create the text layer
    // Note: Only use columns that exist in the schema (layer_type, not type)
    const { data: layer, error: layerError } = await supabase
      .from("ad_layers")
      .insert({
        ad_id: adId,
        layer_order: nextOrder,
        name: content.substring(0, 20) + (content.length > 20 ? "..." : ""),
        layer_type: "text",
        content,
        style: defaultStyle,
        is_visible: true,
        opacity: 1.0,
        transform: {
          x,
          y,
          width: width || 300,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
        metadata: {
          source: "user",
        },
      })
      .select()
      .single();

    if (layerError) throw layerError;

    // Update ad status to editing
    await supabase
      .from("generated_ads")
      .update({ status: "editing" })
      .eq("id", adId);

    // Add 'type' field for frontend compatibility
    const layerWithType = {
      ...layer,
      type: "text",
    };

    return NextResponse.json({ layer: layerWithType });
  } catch (err) {
    console.error("Error adding text layer:", err);
    return NextResponse.json(
      { error: err.message || "Failed to add text layer" },
      { status: 500 }
    );
  }
}
