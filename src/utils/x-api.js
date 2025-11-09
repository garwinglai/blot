/**
 * X (Twitter) API Utilities
 * 
 * Shared functions for posting to X API
 */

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

