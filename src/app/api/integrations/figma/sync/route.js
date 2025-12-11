import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import {
  getFigmaFile,
  extractColorsFromFile,
  extractTypographyFromFile,
  ensureValidToken,
} from "@/services/integrations/figma";

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

    console.log("[Figma Sync] Integration found:", {
      id: integration.id,
      platform_username: integration.platform_username,
      scopes: integration.scopes,
      token_expires_at: integration.token_expires_at,
      connected_at: integration.connected_at,
    });

    // Ensure token is valid
    const accessToken = await ensureValidToken(integration, supabase);
    console.log("[Figma Sync] Using token, expires at:", integration.token_expires_at);

    // Test: Try getting user info first to verify token works
    const testResponse = await fetch("https://api.figma.com/v1/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    console.log("[Figma Sync] Token test (/me):", testResponse.status);
    if (testResponse.ok) {
      const userData = await testResponse.json();
      console.log("[Figma Sync] Token works! User:", userData.handle || userData.email);
    } else {
      console.log("[Figma Sync] Token test failed:", await testResponse.text());
    }

    // Fetch full file data
    const fileData = await getFigmaFile(accessToken, fileKey);

    // Extract styles
    console.log("[Figma Sync] File styles:", Object.keys(fileData.styles || {}).length, "styles found");
    console.log("[Figma Sync] Styles:", JSON.stringify(fileData.styles, null, 2));

    const colors = extractColorsFromFile(fileData);
    const typography = extractTypographyFromFile(fileData);

    console.log("[Figma Sync] Extracted colors:", colors.length);
    console.log("[Figma Sync] Extracted typography:", typography.length);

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
        console.error("Insert error:", insertError);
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
    console.error("Figma sync error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to sync from Figma" },
      { status: 500 }
    );
  }
}
