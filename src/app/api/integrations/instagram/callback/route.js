import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

/**
 * Instagram OAuth callback
 * Instagram uses Meta's Graph API, so this is similar to Meta callback
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');

    if (error) {
      return NextResponse.redirect(
        new URL(`/integrations/callback-success?error=oauth_${error}&platform=instagram`, request.url)
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=missing_params&platform=instagram', request.url)
      );
    }

    const supabase = await createClient();
    
    const { data: stateData, error: stateError } = await supabase
      .from('oauth_states')
      .select('*')
      .eq('state', state)
      .eq('platform', 'instagram')
      .single();
      
    if (stateError || !stateData) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=invalid_state&platform=instagram', request.url)
      );
    }

    if (new Date(stateData.expires_at) < new Date()) {
      await supabase.from('oauth_states').delete().eq('state', state);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=state_expired&platform=instagram', request.url)
      );
    }

    // Exchange code for access token (same as Meta)
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/api/integrations/instagram/callback`;
    
    const tokenParams = new URLSearchParams({
      client_id: process.env.META_APP_ID,
      client_secret: process.env.META_APP_SECRET,
      code,
      redirect_uri: redirectUri
    });

    const tokenResponse = await fetch(`https://graph.facebook.com/v18.0/oauth/access_token?${tokenParams}`, {
      method: 'GET'
    });

    if (!tokenResponse.ok) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=token_exchange_failed&platform=instagram', request.url)
      );
    }

    const tokens = await tokenResponse.json();
    
    // Get Instagram account info via Meta Graph API
    const profileResponse = await fetch(
      `https://graph.facebook.com/v18.0/me?access_token=${tokens.access_token}&fields=id,name`
    );

    if (!profileResponse.ok) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=profile_fetch_failed&platform=instagram', request.url)
      );
    }
    
    const profile = await profileResponse.json();

    // Save to database
    const { error: insertError } = await supabase
      .from('user_integrations')
      .upsert({
        user_id: stateData.user_id,
        platform: 'instagram',
        platform_user_id: profile.id,
        platform_username: profile.name,
        access_token: tokens.access_token,
        refresh_token: null,
        token_expires_at: null,
        scopes: [],
        connected_at: new Date().toISOString(),
        disconnected_at: null, // Clear disconnect timestamp on reconnect
        is_active: true,
        metadata: { name: profile.name }
      }, {
        onConflict: 'user_id,platform'
      });

    if (insertError) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=save_failed&platform=instagram', request.url)
      );
    }

    await supabase.from('oauth_states').delete().eq('state', state);

    return NextResponse.redirect(
      new URL('/integrations/callback-success?platform=instagram', request.url)
    );
  } catch (error) {
    console.error('Error in Instagram callback:', error);
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=callback_failed&platform=instagram', request.url)
    );
  }
}

