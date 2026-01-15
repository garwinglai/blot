/**
 * Ad Editing API
 *
 * POST /api/ads/[id]/edit
 *
 * Supports:
 * - Text editing (headline, subhead, CTA)
 * - Inpainting (region-based edits)
 * - Layer operations (visibility, opacity, transforms)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { editText, previewTextChange } from "@/lib/ads/pipeline/editing/textEdit";
import { inpaintRegion, createMaskFromSelection, createMaskFromStrokes } from "@/lib/ads/pipeline/editing/inpaint";
import {
  createLayerState,
  toggleLayerVisibility,
  setLayerOpacity,
  moveLayer,
  scaleLayer,
  reorderLayer,
  compositeLayers,
} from "@/lib/ads/pipeline/editing/layerOps";

/**
 * POST - Apply edit to ad
 */
export async function POST(request, { params }) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { edit_type, ...editParams } = body;

    // Validate edit type
    const validEditTypes = ["text", "inpaint", "layer", "preview"];
    if (!validEditTypes.includes(edit_type)) {
      return NextResponse.json(
        { error: `edit_type must be one of: ${validEditTypes.join(", ")}` },
        { status: 400 }
      );
    }

    // Fetch the ad record
    const { data: ad, error: fetchError } = await supabase
      .from("generated_ads")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !ad) {
      return NextResponse.json(
        { error: "Ad not found or access denied" },
        { status: 404 }
      );
    }

    // Route to appropriate handler
    switch (edit_type) {
      case "text":
        return handleTextEdit(ad, editParams, supabase);
      case "inpaint":
        return handleInpaint(ad, editParams, supabase);
      case "layer":
        return handleLayerEdit(ad, editParams, supabase);
      case "preview":
        return handlePreview(ad, editParams);
      default:
        return NextResponse.json(
          { error: "Unknown edit type" },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error("[Ad Edit] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to edit ad" },
      { status: 500 }
    );
  }
}

/**
 * Handle text editing
 */
async function handleTextEdit(ad, params, supabase) {
  const { headline, subhead, cta } = params;

  if (!headline && !subhead && !cta) {
    return NextResponse.json(
      { error: "At least one text field (headline, subhead, cta) required" },
      { status: 400 }
    );
  }

  console.log(`[Ad Edit] Text edit for ad ${ad.id}`);

  try {
    // Build context from ad data
    const context = {
      copy: ad.copy_data || ad.pipeline_data?.copy,
      typography: ad.pipeline_data?.typography,
      canvas: ad.pipeline_data?.canvas || { width: 1080, height: 1080 },
    };

    // Apply text changes
    const result = await editText(context, { headline, subhead, cta });

    // Update ad record
    await supabase
      .from("generated_ads")
      .update({
        copy_data: result.copy,
        pipeline_data: {
          ...ad.pipeline_data,
          typography: result.typography,
          last_edit: new Date().toISOString(),
        },
      })
      .eq("id", ad.id);

    return NextResponse.json({
      success: true,
      edit_type: "text",
      updated_copy: result.copy,
      typography_techniques: result.typography.techniques,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Text edit failed: ${error.message}` },
      { status: 500 }
    );
  }
}

/**
 * Handle inpainting
 */
async function handleInpaint(ad, params, supabase) {
  const { selection, strokes, prompt, model = "flux" } = params;

  if (!prompt) {
    return NextResponse.json(
      { error: "prompt is required for inpainting" },
      { status: 400 }
    );
  }

  if (!selection && !strokes) {
    return NextResponse.json(
      { error: "Either selection or strokes required" },
      { status: 400 }
    );
  }

  console.log(`[Ad Edit] Inpaint for ad ${ad.id}: "${prompt}"`);

  try {
    // Get the current composite image
    const compositeUrl = ad.image_url || ad.pipeline_data?.composite?.url;

    if (!compositeUrl) {
      return NextResponse.json(
        { error: "No composite image found for this ad" },
        { status: 400 }
      );
    }

    // Fetch the current composite
    const response = await fetch(compositeUrl);
    const imageBuffer = Buffer.from(await response.arrayBuffer());

    // Get canvas dimensions
    const canvas = ad.pipeline_data?.canvas || { width: 1080, height: 1080 };

    // Create mask
    let maskBuffer;
    if (strokes) {
      maskBuffer = await createMaskFromStrokes(strokes, canvas.width, canvas.height);
    } else {
      maskBuffer = await createMaskFromSelection(
        selection,
        canvas.width,
        canvas.height,
        { feather: selection.feather || 10, shape: selection.shape || "rectangle" }
      );
    }

    // Build context for inpainting
    const context = {
      brandKit: ad.pipeline_data?.brandKit,
      creativeDirection: ad.pipeline_data?.creativeDirection,
    };

    // Run inpainting
    const inpaintResult = await inpaintRegion(imageBuffer, maskBuffer, prompt, {
      model,
      context,
    });

    // Save the new image
    const filename = `ad_${ad.id}_edit_${Date.now()}.png`;
    const path = `${ad.user_id}/${filename}`;

    await supabase.storage
      .from("ads")
      .upload(path, inpaintResult.buffer, {
        contentType: "image/png",
        upsert: true,
      });

    const { data: urlData } = supabase.storage
      .from("ads")
      .getPublicUrl(path);

    // Update ad record with new image
    await supabase
      .from("generated_ads")
      .update({
        image_url: urlData.publicUrl,
        pipeline_data: {
          ...ad.pipeline_data,
          edits: [
            ...(ad.pipeline_data?.edits || []),
            {
              type: "inpaint",
              prompt,
              timestamp: new Date().toISOString(),
            },
          ],
        },
      })
      .eq("id", ad.id);

    return NextResponse.json({
      success: true,
      edit_type: "inpaint",
      new_image_url: urlData.publicUrl,
      prompt,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Inpaint failed: ${error.message}` },
      { status: 500 }
    );
  }
}

/**
 * Handle layer operations
 */
async function handleLayerEdit(ad, params, supabase) {
  const { operation, layer_id, value } = params;

  const validOperations = [
    "toggle_visibility",
    "set_opacity",
    "move",
    "scale",
    "reorder",
  ];

  if (!validOperations.includes(operation)) {
    return NextResponse.json(
      { error: `operation must be one of: ${validOperations.join(", ")}` },
      { status: 400 }
    );
  }

  if (!layer_id) {
    return NextResponse.json(
      { error: "layer_id is required" },
      { status: 400 }
    );
  }

  console.log(`[Ad Edit] Layer ${operation} for ${layer_id} on ad ${ad.id}`);

  try {
    // Get current layer state
    let layers = ad.pipeline_data?.layers || [];

    if (layers.length === 0) {
      // Initialize layer state if not present
      layers = createLayerState(ad.pipeline_data?.composite?.layers || []);
    }

    // Apply operation
    let updatedLayers = layers;

    switch (operation) {
      case "toggle_visibility":
        updatedLayers = toggleLayerVisibility(layers, layer_id);
        break;
      case "set_opacity":
        if (typeof value !== "number") {
          return NextResponse.json({ error: "value (opacity) must be a number 0-1" }, { status: 400 });
        }
        updatedLayers = setLayerOpacity(layers, layer_id, value);
        break;
      case "move":
        if (value?.x === undefined || value?.y === undefined) {
          return NextResponse.json({ error: "value must include x and y coordinates" }, { status: 400 });
        }
        updatedLayers = moveLayer(layers, layer_id, value);
        break;
      case "scale":
        if (typeof value !== "number") {
          return NextResponse.json({ error: "value (scale) must be a number" }, { status: 400 });
        }
        updatedLayers = scaleLayer(layers, layer_id, value);
        break;
      case "reorder":
        if (typeof value !== "number") {
          return NextResponse.json({ error: "value (new index) must be a number" }, { status: 400 });
        }
        updatedLayers = reorderLayer(layers, layer_id, value);
        break;
    }

    // Update ad record
    const { error: updateError } = await supabase
      .from("generated_ads")
      .update({
        pipeline_data: {
          ...ad.pipeline_data,
          layers: updatedLayers,
          last_edit: new Date().toISOString(),
        },
      })
      .eq("id", ad.id);

    if (updateError) {
      console.error(`[Ad Edit] Supabase update failed:`, updateError.message);
      return NextResponse.json(
        { error: `Failed to save layer changes: ${updateError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      edit_type: "layer",
      operation,
      layer_id,
      updated_layers: updatedLayers,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Layer edit failed: ${error.message}` },
      { status: 500 }
    );
  }
}

/**
 * Handle preview (quick validation without full render)
 */
async function handlePreview(ad, params) {
  const { headline, subhead, cta } = params;

  try {
    const typography = ad.pipeline_data?.typography;

    if (!typography) {
      return NextResponse.json({
        success: true,
        preview: {
          allFit: true,
          warning: null,
        },
      });
    }

    const preview = previewTextChange(typography, { headline, subhead, cta });

    return NextResponse.json({
      success: true,
      preview,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Preview failed: ${error.message}` },
      { status: 500 }
    );
  }
}
