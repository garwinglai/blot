import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import crypto from "crypto";

/**
 * Instagram OAuth uses Meta's Graph API
 * This is essentially the same as Meta but requests Instagram-specific permissions
 */
export async function GET(request) {
  try {
    const supabase = await createClient();
    
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.redirect(new URL('/sign-in', request.url));
    }

    if (!process.env.META_APP_ID) {
      console.error('Meta/Instagram credentials not configured');
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=instagram_not_configured&platform=instagram', request.url)
      );
    }

    // For now, redirect to Meta auth with Instagram scopes
    // Instagram uses Meta's OAuth system
    const state = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    
    await supabase.from('oauth_states').insert({
      user_id: user.id,
      state,
      platform: 'instagram',
      expires_at: expiresAt
    });

    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/api/integrations/instagram/callback`;
    
    const params = new URLSearchParams({
      client_id: process.env.META_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope: 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement'
    });

    const authUrl = `https://www.facebook.com/v18.0/dialog/oauth?${params}`;
    
    return NextResponse.redirect(authUrl);
  } catch (error) {
    console.error('Error in Instagram authorization:', error);
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=authorization_failed&platform=instagram', request.url)
    );
  }
}

