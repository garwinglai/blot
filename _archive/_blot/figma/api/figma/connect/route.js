import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getFigmaUser, buildFigmaAuthUrl } from "@/services/integrations/figma";
import { randomBytes } from "crypto";

/**
 * GET: Start OAuth flow - returns the Figma authorization URL
 */
export async function GET() {
  try {
    const { user, error } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    // Generate state parameter for CSRF protection
    const state = randomBytes(32).toString("hex");
    const authUrl = buildFigmaAuthUrl(state);

    // Create response with OAuth URL
    const response = NextResponse.json({ url: authUrl });

    // Store state in cookie for verification in callback
    response.cookies.set("figma_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 10, // 10 minutes
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Figma connect error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to start Figma connection" },
      { status: 500 }
    );
  }
}

/**
 * POST: Connect Figma using Personal Access Token
 * Validates the token and stores it in user_integrations
 */
export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const { token } = await request.json();

    if (!token) {
      return NextResponse.json(
        { error: "Token is required" },
        { status: 400 }
      );
    }

    // Validate token format (Figma PATs start with figd_)
    if (!token.startsWith("figd_")) {
      return NextResponse.json(
        { error: "Invalid token format. Figma tokens start with 'figd_'" },
        { status: 400 }
      );
    }

    // Test the token by fetching user info
    let figmaUser;
    try {
      figmaUser = await getFigmaUser(token);
    } catch (error) {
      console.error("Token validation failed:", error);
      return NextResponse.json(
        { error: "Invalid or expired token. Please check your token and try again." },
        { status: 401 }
      );
    }

    // Check if integration already exists
    const { data: existingIntegration } = await supabase
      .from("user_integrations")
      .select("id")
      .eq("user_id", user.id)
      .eq("platform", "figma")
      .single();

    const integrationData = {
      user_id: user.id,
      platform: "figma",
      platform_user_id: figmaUser.id,
      platform_username: figmaUser.handle || figmaUser.email,
      access_token: token,
      refresh_token: null, // PATs don't have refresh tokens
      token_expires_at: null, // We'll let users manage expiry manually for now
      scopes: ["file_content:read"],
      connected_at: new Date().toISOString(),
      is_active: true,
      metadata: {
        figma_email: figmaUser.email,
        figma_img_url: figmaUser.img_url,
        auth_type: "pat", // Mark as PAT for future migration
      },
      updated_at: new Date().toISOString(),
    };

    if (existingIntegration) {
      const { error: updateError } = await supabase
        .from("user_integrations")
        .update(integrationData)
        .eq("id", existingIntegration.id);

      if (updateError) {
        console.error("Failed to update integration:", updateError);
        throw updateError;
      }
    } else {
      const { error: insertError } = await supabase
        .from("user_integrations")
        .insert(integrationData);

      if (insertError) {
        console.error("Failed to insert integration:", insertError);
        throw insertError;
      }
    }

    return NextResponse.json({
      success: true,
      user: {
        handle: figmaUser.handle,
        email: figmaUser.email,
        img_url: figmaUser.img_url,
      },
    });
  } catch (error) {
    console.error("Figma connect error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to connect Figma" },
      { status: 500 }
    );
  }
}
