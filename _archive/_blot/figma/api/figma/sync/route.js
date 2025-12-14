import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  getFigmaFile,
  extractColorsFromFile,
  extractTypographyFromFile,
  ensureValidToken,
} from "@/services/integrations/figma";

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const { fileKey, fileName } = await request.json();

    if (!fileKey || !fileName) {
      return NextResponse.json(
        { error: "File key and name are required" },
        { status: 400 }
      );
    }

    // Get user's Figma integration
    const { data: integration, error: integrationError } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "figma")
      .eq("is_active", true)
      .single();

    if (integrationError || !integration) {
      return NextResponse.json(
        { error: "Figma not connected" },
        { status: 404 }
      );
    }

    // Ensure token is valid
    const accessToken = await ensureValidToken(integration, supabase);

    // Fetch full file data
    const fileData = await getFigmaFile(accessToken, fileKey);

    // Extract styles
    const colors = extractColorsFromFile(fileData);
    const typography = extractTypographyFromFile(fileData);

    // Delete existing brand assets for this user from Figma
    await supabase
      .from("brand_assets")
      .delete()
      .eq("user_id", user.id)
      .eq("source", "figma");

    // Insert new brand assets
    const brandAssets = [];

    colors.forEach((color, index) => {
      brandAssets.push({
        user_id: user.id,
        source: "figma",
        source_file_key: fileKey,
        source_file_name: fileName,
        asset_type: "color",
        name: color.name,
        value: {
          hex: color.hex,
          opacity: color.opacity,
        },
        sort_order: index,
      });
    });

    typography.forEach((type, index) => {
      brandAssets.push({
        user_id: user.id,
        source: "figma",
        source_file_key: fileKey,
        source_file_name: fileName,
        asset_type: "typography",
        name: type.name,
        value: {
          fontFamily: type.fontFamily,
          fontWeight: type.fontWeight,
          fontSize: type.fontSize,
          lineHeight: type.lineHeight,
          letterSpacing: type.letterSpacing,
        },
        sort_order: index,
      });
    });

    if (brandAssets.length > 0) {
      const { error: insertError } = await supabase
        .from("brand_assets")
        .insert(brandAssets);

      if (insertError) {
        throw new Error("Failed to save brand assets");
      }
    }

    // Update integration metadata with selected file info
    await supabase
      .from("user_integrations")
      .update({
        metadata: {
          ...integration.metadata,
          selected_file_key: fileKey,
          selected_file_name: fileName,
        },
        last_synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", integration.id);

    return NextResponse.json({
      success: true,
      synced: {
        colors: colors.length,
        typography: typography.length,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to sync from Figma" },
      { status: 500 }
    );
  }
}
