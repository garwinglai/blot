/**
 * Scheduled Post Executor Cron Job
 * 
 * This API endpoint should be called by a cron job (e.g., Vercel Cron, GitHub Actions)
 * every 5-10 minutes to check for and execute scheduled posts.
 * 
 * It will:
 * 1. Find all posts scheduled for now or earlier
 * 2. Post them to X using the user's access token
 * 3. Update the status to 'posted' or 'failed'
 * 
 * GET /api/cron/execute-scheduled-posts
 * 
 * Security: Should be protected by a cron secret in production
 */

import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function GET(request) {
  try {
    console.log("⏰ Cron job triggered: Executing scheduled posts");

    // Verify cron secret (for security in production)
    const authHeader = request.headers.get("authorization");
    if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.error("❌ Unauthorized cron request");
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const supabase = await createClient();

    // Find all posts that are scheduled for now or earlier and not yet posted
    const { data: scheduledPosts, error: fetchError } = await supabase
      .from("scheduled_posts")
      .select(`
        *,
        user_integrations (
          access_token,
          refresh_token,
          platform_username
        )
      `)
      .eq("status", "scheduled")
      .lte("scheduled_for", new Date().toISOString())
      .order("scheduled_for", { ascending: true })
      .limit(50); // Process up to 50 posts per run

    if (fetchError) {
      console.error("❌ Error fetching scheduled posts:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch scheduled posts" },
        { status: 500 }
      );
    }

    if (!scheduledPosts || scheduledPosts.length === 0) {
      console.log("✅ No posts to execute at this time");
      return NextResponse.json({
        success: true,
        message: "No posts to execute",
        postsProcessed: 0,
      });
    }

    console.log(`📝 Found ${scheduledPosts.length} posts to execute`);

    const results = {
      success: 0,
      failed: 0,
      errors: [],
    };

    // Process each post
    for (const post of scheduledPosts) {
      try {
        console.log(`📤 Posting to X: ${post.id}`);

        // Get the access token from the integration
        const accessToken = post.user_integrations?.access_token;
        if (!accessToken) {
          throw new Error("No access token available for user integration");
        }

        // Post to X API
        const postResult = await postToX(post.content, accessToken);

        if (postResult.success) {
          // Update post status to 'posted'
          await supabase
            .from("scheduled_posts")
            .update({
              status: "posted",
              posted_at: new Date().toISOString(),
              platform_post_id: postResult.postId,
              platform_response: postResult.response,
            })
            .eq("id", post.id);

          console.log(`✅ Successfully posted: ${post.id}`);
          results.success++;
        } else {
          throw new Error(postResult.error || "Failed to post to X");
        }
      } catch (error) {
        console.error(`❌ Failed to post ${post.id}:`, error);

        // Update post status to 'failed'
        await supabase
          .from("scheduled_posts")
          .update({
            status: "failed",
            error_message: error.message,
            retry_count: (post.retry_count || 0) + 1,
          })
          .eq("id", post.id);

        results.failed++;
        results.errors.push({
          postId: post.id,
          error: error.message,
        });
      }
    }

    console.log(`✅ Cron job completed: ${results.success} succeeded, ${results.failed} failed`);

    return NextResponse.json({
      success: true,
      postsProcessed: scheduledPosts.length,
      results,
    });
  } catch (error) {
    console.error("❌ Cron job error:", error);
    return NextResponse.json(
      {
        error: "Cron job failed",
        details: error.message,
      },
      { status: 500 }
    );
  }
}

/**
 * Post to X (Twitter) API
 * 
 * @param {string} content - The tweet content
 * @param {string} accessToken - The user's X access token
 * @returns {Object} - { success: boolean, postId?: string, response?: object, error?: string }
 */
async function postToX(content, accessToken) {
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

/**
 * Allow this endpoint to be called (required for Vercel Cron)
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

