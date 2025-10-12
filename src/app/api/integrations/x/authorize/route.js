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

    // Check if X credentials are configured
    if (!process.env.X_CLIENT_ID) {
      console.error('X_CLIENT_ID not configured');
      return NextResponse.redirect(
        new URL('/integrations?error=x_not_configured', request.url)
      );
    }

    // Generate state token for CSRF protection
    const state = crypto.randomUUID();
    
    // Generate code verifier and challenge for PKCE
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    // Store state temporarily (expires in 10 minutes)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    
    const { error: stateError } = await supabase
      .from('oauth_states')
      .insert({
        user_id: user.id,
        state,
        platform: 'x',
        code_verifier: codeVerifier,
        expires_at: expiresAt
      });

    if (stateError) {
      console.error('Error storing OAuth state:', stateError);
      return NextResponse.redirect(
        new URL('/integrations?error=state_error', request.url)
      );
    }

    // Build X OAuth URL
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/api/integrations/x/callback`;
    
    console.log('X OAuth Debug:', {
      redirectUri,
      clientId: process.env.X_CLIENT_ID?.slice(0, 10) + '...',
      appUrl: process.env.NEXT_PUBLIC_APP_URL,
      origin: request.nextUrl.origin
    });
    
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: process.env.X_CLIENT_ID,
      redirect_uri: redirectUri,
      scope: 'tweet.read tweet.write users.read offline.access',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    const authUrl = `https://twitter.com/i/oauth2/authorize?${params}`;
    
    console.log('Redirecting to X:', authUrl.substring(0, 100) + '...');
    
    return NextResponse.redirect(authUrl);
  } catch (error) {
    console.error('Error in X authorization:', error);
    return NextResponse.redirect(
      new URL('/integrations?error=authorization_failed', request.url)
    );
  }
}

