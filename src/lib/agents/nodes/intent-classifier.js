/**
 * Intent Classifier Node
 * 
 * Determines what the user wants to do based on their message.
 * Routes to appropriate workflow (posting, marketing advice, general chat, etc.)
 */

import { createModel } from "../core/models.js";
import { extractTokenUsage } from "../core/token-tracker.js";
import { SystemMessage } from "@langchain/core/messages";

/**
 * Intent Classifier Agent
 * Analyzes user message and determines intent
 */
export async function intentClassifierAgent(state) {
  console.log(
    `🎯 Intent Classifier Reached: Analyzing intent (${
      state.messages?.length || 0
    } messages in history)`
  );

  const model = createModel();
  const messages = state.messages || [];
  const previousIntent = state.intent;
  const currentStep = state.currentStep;

  // Build context-aware prompt
  let contextHint = "";
  if (
    previousIntent === "other_platform" &&
    currentStep === "other_platform_response"
  ) {
    contextHint = `\n\nIMPORTANT CONTEXT: The user previously asked about a platform that's not supported yet (Facebook/Instagram/etc). 
I just offered to help them with X (Twitter) posting instead. 
If the user responds with affirmative words like "ok", "yes", "sure", "sounds good", "let's do it", "go ahead", classify as "x_posting".`;
  }

  const systemPrompt = new SystemMessage(
    `You are an intent classifier for a marketing AI. Analyze the user's message and determine their intent.

Possible intents:
- "x_posting": User wants to schedule/post on X (Twitter)
- "other_platform": User asks about Meta, Instagram, Facebook, TikTok, LinkedIn, or other social platforms
- "marketing_advice": User is asking for marketing strategy, advertising advice, campaign tips, conversion optimization, funnel strategy, audience targeting, content strategy, or any marketing/advertising expertise
- "general_chat": General questions, clarifications, or casual conversation

Look for keywords:
- x_posting: "X", "Twitter", "tweet", "post to X", "schedule X posts"
- other_platform: "Facebook", "Meta", "Instagram", "TikTok", "LinkedIn", "social media" (when not X-specific)
- marketing_advice: "marketing strategy", "how do I", "should I", "what's the best way to", "advertising", "ads", "conversions", "funnel", "targeting", "reach", "engagement", "ROI", "brand strategy", "content strategy", "audience", "growth", "leads"
- general_chat: questions about features, help, general conversation${contextHint}

Respond with ONLY the intent name, nothing else.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);
  const intent = response.content.trim().toLowerCase();

  // Extract token usage
  const tokenUsage = extractTokenUsage(response);
  console.log("🔍 Intent Classifier Token Usage:", tokenUsage);

  console.log(`✅ Intent classified: ${intent}`);

  // Build updates based on intent
  const updates = {
    intent,
    currentStep: "intent_classified",
    tokenUsage,
  };

  // If intent is x_posting, automatically set platform to 'x'
  if (intent === "x_posting") {
    updates.requiredInfo = {
      platform: "x",
    };

    // If transitioning from other_platform to x_posting, reset gathering state
    if (previousIntent === "other_platform") {
      updates.gatheringComplete = false;
    }
  }

  return updates;
}

