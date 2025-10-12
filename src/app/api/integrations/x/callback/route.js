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
      console.error('OAuth error from X:', error);
      return NextResponse.redirect(
        new URL(`/integrations/callback-success?error=oauth_${error}&platform=x`, request.url)
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=missing_params&platform=x', request.url)
      );
    }

    const supabase = await createClient();
    
    // Verify state token
    const { data: stateData, error: stateError } = await supabase
      .from('oauth_states')
      .select('*')
      .eq('state', state)
      .eq('platform', 'x')
      .single();
      
    if (stateError || !stateData) {
      console.error('Invalid state token:', stateError);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=invalid_state&platform=x', request.url)
      );
    }

    // Check if state expired
    if (new Date(stateData.expires_at) < new Date()) {
      await supabase.from('oauth_states').delete().eq('state', state);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=state_expired&platform=x', request.url)
      );
    }

    // Check if X credentials are configured
    if (!process.env.X_CLIENT_ID || !process.env.X_CLIENT_SECRET) {
      console.error('X credentials not configured');
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=x_not_configured&platform=x', request.url)
      );
    }

    // Exchange code for access token
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/api/integrations/x/callback`;
    
    const tokenParams = new URLSearchParams({
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code_verifier: stateData.code_verifier
    });

    const basicAuth = Buffer.from(
      `${process.env.X_CLIENT_ID}:${process.env.X_CLIENT_SECRET}`
    ).toString('base64');

    const tokenResponse = await fetch('https://api.twitter.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${basicAuth}`
      },
      body: tokenParams
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error('Token exchange failed:', errorText);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=token_exchange_failed&platform=x', request.url)
      );
    }

    const tokens = await tokenResponse.json();
    
    // Get X user profile
    const profileResponse = await fetch('https://api.twitter.com/2/users/me', {
      headers: {
        'Authorization': `Bearer ${tokens.access_token}`
      }
    });

    if (!profileResponse.ok) {
      console.error('Failed to fetch X profile');
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=profile_fetch_failed&platform=x', request.url)
      );
    }
    
    const profileData = await profileResponse.json();
    const profile = profileData.data;

    // Calculate token expiry
    const tokenExpiresAt = tokens.expires_in 
      ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      : null;

    // Save to database
    const { error: insertError } = await supabase
      .from('user_integrations')
      .upsert({
        user_id: stateData.user_id,
        platform: 'x',
        platform_user_id: profile.id,
        platform_username: profile.username,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || null,
        token_expires_at: tokenExpiresAt,
        scopes: tokens.scope ? tokens.scope.split(' ') : [],
        connected_at: new Date().toISOString(),
        disconnected_at: null, // Clear disconnect timestamp on reconnect
        is_active: true,
        metadata: {
          name: profile.name,
          profile_image_url: profile.profile_image_url
        }
      }, {
        onConflict: 'user_id,platform'
      });

    if (insertError) {
      console.error('Error saving integration:', insertError);
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=save_failed&platform=x', request.url)
      );
    }

    // Clean up state
    await supabase.from('oauth_states').delete().eq('state', state);

    // Redirect to success page (works for both popup and full-page flow)
    return NextResponse.redirect(
      new URL('/integrations/callback-success?platform=x', request.url)
    );
  } catch (error) {
    console.error('Error in X callback:', error);
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=callback_failed&platform=x', request.url)
    );
  }
}

