import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import {
  exchangeCodeForToken,
  getFigmaUser,
} from "@/services/integrations/figma";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  // Handle OAuth errors
  if (error) {
    console.error("Figma OAuth error:", error);
    return NextResponse.redirect(
      new URL("/settings?tab=integrations&figma=error", request.url)
    );
  }

  if (!code) {
    return NextResponse.redirect(
      new URL("/settings?tab=integrations&figma=error", request.url)
    );
  }

  // Verify state parameter
  const storedState = request.cookies.get("figma_oauth_state")?.value;
  if (!storedState || storedState !== state) {
    console.error("State mismatch:", { storedState, state });
    return NextResponse.redirect(
      new URL("/settings?tab=integrations&figma=error", request.url)
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Exchange code for tokens
    const tokenData = await exchangeCodeForToken(code);

    // Get Figma user info
    const figmaUser = await getFigmaUser(tokenData.access_token);

    // Calculate token expiry (Figma tokens typically last ~2 hours)
    const expiresAt = new Date(
      Date.now() + (tokenData.expires_in || 7200) * 1000
    );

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
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      token_expires_at: expiresAt.toISOString(),
      scopes: ["current_user:read", "file_content:read", "file_metadata:read"],
      connected_at: new Date().toISOString(),
      is_active: true,
      metadata: {
        figma_email: figmaUser.email,
        figma_img_url: figmaUser.img_url,
      },
      updated_at: new Date().toISOString(),
    };

    if (existingIntegration) {
      // Update existing integration
      const { error: updateError } = await supabase
        .from("user_integrations")
        .update(integrationData)
        .eq("id", existingIntegration.id);

      if (updateError) {
        console.error("Failed to update integration:", updateError);
        throw updateError;
      }
    } else {
      // Create new integration
      const { error: insertError } = await supabase
        .from("user_integrations")
        .insert(integrationData);

      if (insertError) {
        console.error("Failed to insert integration:", insertError);
        throw insertError;
      }
    }

    console.log("Integration saved successfully for user:", user.id);

    // Return HTML that closes popup and notifies parent
    const html = `
      <!DOCTYPE html>
      <html>
        <head><title>Figma Connected</title></head>
        <body>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'figma-oauth-success' }, '*');
              window.close();
            } else {
              window.location.href = '/settings?tab=integrations&figma=connected';
            }
          </script>
          <p>Connected! This window should close automatically...</p>
        </body>
      </html>
    `;

    const response = new NextResponse(html, {
      headers: { 'Content-Type': 'text/html' },
    });
    response.cookies.delete("figma_oauth_state");

    return response;
  } catch (error) {
    console.error("Figma callback error:", error);

    // Return HTML for error case too
    const html = `
      <!DOCTYPE html>
      <html>
        <head><title>Figma Error</title></head>
        <body>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'figma-oauth-error' }, '*');
              window.close();
            } else {
              window.location.href = '/settings?tab=integrations&figma=error';
            }
          </script>
          <p>Error connecting. This window should close automatically...</p>
        </body>
      </html>
    `;

    return new NextResponse(html, {
      headers: { 'Content-Type': 'text/html' },
    });
  }
}
