import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');

    // Handle OAuth errors
    if (error) {
      console.error('OAuth error from Meta:', error);
      return NextResponse.redirect(
        new URL(`/integrations/callback-success?error=oauth_${error}&platform=meta`, request.url)
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=missing_params&platform=meta', request.url)
      );
    }

    const supabase = await createClient();
    
    // Verify state token
    const { data: stateData, error: stateError } = await supabase
      .from('oauth_states')
      .select('*')
      .eq('state', state)
      .eq('platform', 'meta')
      .single();
      
    if (stateError || !stateData) {
      console.error('Invalid state token:', stateError);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=invalid_state&platform=meta', request.url)
      );
    }

    // Check if state expired
    if (new Date(stateData.expires_at) < new Date()) {
      await supabase.from('oauth_states').delete().eq('state', state);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=state_expired&platform=meta', request.url)
      );
    }

    // Exchange code for access token
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/api/integrations/meta/callback`;
    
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
      const errorText = await tokenResponse.text();
      console.error('Token exchange failed:', errorText);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=token_exchange_failed&platform=meta', request.url)
      );
    }

    const tokens = await tokenResponse.json();
    
    // Get Meta user profile
    const profileResponse = await fetch(
      `https://graph.facebook.com/v18.0/me?access_token=${tokens.access_token}&fields=id,name`
    );

    if (!profileResponse.ok) {
      console.error('Failed to fetch Meta profile');
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=profile_fetch_failed&platform=meta', request.url)
      );
    }
    
    const profile = await profileResponse.json();

    // Save to database
    const { error: insertError } = await supabase
      .from('user_integrations')
      .upsert({
        user_id: stateData.user_id,
        platform: 'meta',
        platform_user_id: profile.id,
        platform_username: profile.name,
        access_token: tokens.access_token,
        refresh_token: null,
        token_expires_at: null, // Meta tokens don't expire by default
        scopes: [],
        connected_at: new Date().toISOString(),
        disconnected_at: null, // Clear disconnect timestamp on reconnect
        is_active: true,
        metadata: {
          name: profile.name
        }
      }, {
        onConflict: 'user_id,platform'
      });

    if (insertError) {
      console.error('Error saving integration:', insertError);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=save_failed&platform=meta', request.url)
      );
    }

    // Clean up state
    await supabase.from('oauth_states').delete().eq('state', state);

    // Redirect to success page
    return NextResponse.redirect(
      new URL('/integrations/callback-success?platform=meta', request.url)
    );
  } catch (error) {
    console.error('Error in Meta callback:', error);
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=callback_failed&platform=meta', request.url)
    );
  }
}

