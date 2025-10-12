import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import crypto from "crypto";

export async function GET(request) {
  try {
    const supabase = await createClient();
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.redirect(new URL('/sign-in', request.url));
    }

    // Check if Meta credentials are configured
    if (!process.env.META_APP_ID || !process.env.META_APP_SECRET) {
      console.error('Meta credentials not configured');
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=meta_not_configured&platform=meta', request.url)
      );
    }

    // Generate state token for CSRF protection
    const state = crypto.randomUUID();

    // Store state temporarily (expires in 10 minutes)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    
    const { error: stateError } = await supabase
      .from('oauth_states')
      .insert({
        user_id: user.id,
        state,
        platform: 'meta',
        expires_at: expiresAt
      });

    if (stateError) {
      console.error('Error storing OAuth state:', stateError);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=state_error&platform=meta', request.url)
      );
    }

    // Build Meta OAuth URL
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/api/integrations/meta/callback`;
    
    const params = new URLSearchParams({
      client_id: process.env.META_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope: 'pages_manage_posts,pages_read_engagement,instagram_basic,instagram_content_publish'
    });

    const authUrl = `https://www.facebook.com/v18.0/dialog/oauth?${params}`;
    
    return NextResponse.redirect(authUrl);
  } catch (error) {
    console.error('Error in Meta authorization:', error);
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=authorization_failed&platform=meta', request.url)
    );
  }
}

