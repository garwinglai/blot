/**
 * X (Twitter) Executor Agent
 * 
 * Handles X-specific posting logic including:
 * - Token refresh
 * - API calls
 * - Scheduling posts
 */

import { AIMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";
import { postToX, refreshXToken } from "@/utils/x-api";
import { generatePostSchedule } from "./scheduler.js";

/**
 * X Executor Agent
 * Creates and schedules posts to X
 */
export async function xExecutorAgent(state) {
  console.log("🚀 X Executor Reached: Scheduling posts...");

  const supabase = await createClient();
  const userId = state.userId;
  const campaignId = state.campaignId;
  const plan = state.plan;

  try {
    // Check if user has X connected
    const { data: integration, error: integrationError } = await supabase
      .from("user_integrations")
      .select("id, access_token, refresh_token, token_expires_at")
      .eq("user_id", userId)
      .eq("platform", "x")
      .eq("is_active", true)
      .single();

    if (integrationError || !integration) {
      console.log("X integration not found for user");
      return {
        messages: [
          new AIMessage(
            "⚠️ You need to connect your X account first! Go to the Integrations page to connect."
          ),
        ],
        executionResult: { error: "X not connected" },
        currentStep: "execution_failed",
      };
    }

    // Generate posting schedule using plan and requiredInfo from state
    const scheduledPosts = generatePostSchedule(plan, state.requiredInfo);

    console.log(`Generated ${scheduledPosts.length} posts to schedule`);

    // Insert into database
    const { data: insertedPosts, error: insertError } = await supabase
      .from("scheduled_posts")
      .insert(
        scheduledPosts.map((post) => ({
          user_id: userId,
          campaign_id: campaignId,
          platform: "x",
          content: post.content,
          scheduled_for: post.scheduledFor,
          status: "scheduled",
          integration_id: integration.id,
          metadata: {
            goal: post.goal,
            audience: post.audience,
            generatedAt: new Date().toISOString(),
          },
        }))
      )
      .select();

    if (insertError) {
      console.error("Failed to insert scheduled posts:", insertError);
      throw insertError;
    }

    console.log(`✅ Scheduled ${insertedPosts.length} posts`);

    // If schedule type is immediate, post to X right away
    let immediatePostResults = [];
    if (state.requiredInfo.scheduleType === "immediate") {
      console.log("📤 Posting immediately to X...");

      // Check if token is expired and refresh if needed
      let accessToken = integration.access_token;
      const tokenExpiresAt = integration.token_expires_at;
      
      if (tokenExpiresAt && new Date(tokenExpiresAt) < new Date()) {
        console.log("🔄 Access token expired, refreshing...");
        
        if (!integration.refresh_token) {
          console.error("❌ No refresh token available");
          return {
            messages: [
              new AIMessage(
                "⚠️ Your X connection has expired and cannot be refreshed automatically. Please reconnect your X account in the Integrations page."
              ),
            ],
            executionResult: { error: "Token expired, no refresh token" },
            currentStep: "execution_failed",
          };
        }
        
        const refreshResult = await refreshXToken(
          integration.refresh_token,
          supabase,
          integration.id
        );
        
        if (!refreshResult.success) {
          console.error("❌ Token refresh failed:", refreshResult.error);
          return {
            messages: [
              new AIMessage(
                "⚠️ Unable to refresh your X connection. Please reconnect your X account in the Integrations page."
              ),
            ],
            executionResult: { error: "Token refresh failed" },
            currentStep: "execution_failed",
          };
        }
        
        accessToken = refreshResult.accessToken;
        console.log("✅ Token refreshed successfully");
      }

      for (const post of insertedPosts) {
        try {
          const postResult = await postToX(post.content, accessToken);

          if (postResult.success) {
            await supabase
              .from("scheduled_posts")
              .update({
                status: "posted",
                posted_at: new Date().toISOString(),
                platform_post_id: postResult.postId,
                platform_response: postResult.response,
              })
              .eq("id", post.id);

            console.log(`✅ Successfully posted immediately: ${post.id}`);
            immediatePostResults.push({ success: true, postId: post.id });
          } else {
            throw new Error(postResult.error || "Failed to post to X");
          }
        } catch (error) {
          console.error(`❌ Failed to post immediately ${post.id}:`, error);

          await supabase
            .from("scheduled_posts")
            .update({
              status: "failed",
              error_message: error.message,
              retry_count: 1,
            })
            .eq("id", post.id);

          immediatePostResults.push({ success: false, postId: post.id, error: error.message });
        }
      }
    }

    // Format start date/time for success message
    const startInfo = state.requiredInfo.scheduleType === "immediate"
      ? "now"
      : state.requiredInfo.startDate
      ? new Date(state.requiredInfo.startDate).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "soon";

    // Customize success message based on whether posts were posted immediately
    let successMessage;
    if (state.requiredInfo.scheduleType === "immediate") {
      const successfulPosts = immediatePostResults.filter(r => r.success).length;
      const failedPosts = immediatePostResults.filter(r => !r.success).length;

      if (failedPosts === 0) {
        successMessage = `✅ **Posted Successfully!**

Your ${insertedPosts.length === 1 ? "post is" : `${insertedPosts.length} posts are`} now live on X!

**What's next:**
- View your ${insertedPosts.length === 1 ? "post" : "posts"} on X
- Check engagement in your campaign dashboard
- I'll track performance for you

You're all set! 🚀`;
      } else if (successfulPosts > 0) {
        successMessage = `⚠️ **Partially Posted**

${successfulPosts} ${successfulPosts === 1 ? "post" : "posts"} posted successfully, but ${failedPosts} failed.

Check your campaign dashboard for details. You can retry the failed posts from there.`;
      } else {
        successMessage = `❌ **Posting Failed**

Unable to post to X at this time. This could be due to:
- X API rate limits
- Connection issues
- Token expiration

Your posts are saved and you can retry from your campaign dashboard.`;
      }
    } else {
      successMessage = `✅ **Schedule Activated!**

I've scheduled ${insertedPosts.length} X ${insertedPosts.length === 1 ? "post" : "posts"} starting ${startInfo}.

**What's next:**
- Posts will automatically go live at scheduled times
- View/edit them in your campaign dashboard
- I'll notify you when each post goes live

You're all set! 🚀`;
    }

    return {
      messages: [new AIMessage(successMessage)],
      executionResult: {
        success: true,
        postsScheduled: insertedPosts.length,
        postIds: insertedPosts.map((p) => p.id),
        immediatelyPosted: state.requiredInfo.scheduleType === "immediate"
          ? immediatePostResults.filter(r => r.success).length
          : 0,
      },
      currentStep: "execution_complete",
      awaitingApproval: false,
      approved: null,
      missingInfo: [],
    };
  } catch (error) {
    console.error("Executor error:", error);

    return {
      messages: [
        new AIMessage(
          `Sorry, I encountered an error while scheduling: ${error.message}`
        ),
      ],
      executionResult: { error: error.message },
      currentStep: "execution_failed",
    };
  }
}

// Re-export as executorAgent for backwards compatibility
export const executorAgent = xExecutorAgent;

