/**
 * X (Twitter) API Utilities
 * 
 * Shared functions for posting to X API
 */

/**
 * Refresh X OAuth token using refresh token
 * 
 * @param {string} refreshToken - The refresh token
 * @param {Object} supabase - Supabase client
 * @param {string} integrationId - Integration ID to update
 * @returns {Object} - { success: boolean, accessToken?: string, error?: string }
 */
export async function refreshXToken(refreshToken, supabase, integrationId) {
  try {
    console.log("🔄 Refreshing X access token...");

    const tokenParams = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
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
      console.error('Token refresh failed:', errorText);
      return {
        success: false,
        error: 'Failed to refresh token'
      };
    }

    const tokens = await tokenResponse.json();

    // Calculate new expiry
    const tokenExpiresAt = tokens.expires_in 
      ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      : null;

    // Update tokens in database
    await supabase
      .from('user_integrations')
      .update({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || refreshToken, // Use new or keep old
        token_expires_at: tokenExpiresAt,
      })
      .eq('id', integrationId);

    console.log("✅ X token refreshed successfully");

    return {
      success: true,
      accessToken: tokens.access_token,
    };
  } catch (error) {
    console.error('Error refreshing X token:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Post to X (Twitter) API
 * 
 * @param {string} content - The tweet content
 * @param {string} accessToken - The user's X access token
 * @returns {Object} - { success: boolean, postId?: string, response?: object, error?: string }
 */
export async function postToX(content, accessToken) {
  try {
    // X API v2 endpoint for creating tweets
    const response = await fetch("https://api.twitter.com/2/tweets", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: content,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("X API error:", data);
      return {
        success: false,
        error: data.detail || data.error || "Failed to post to X",
      };
    }

    return {
      success: true,
      postId: data.data?.id,
      response: data,
    };
  } catch (error) {
    console.error("Error calling X API:", error);
    return {
      success: false,
      error: error.message,
    };
  }
}

