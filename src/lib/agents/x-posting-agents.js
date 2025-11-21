/**
 * Agent implementations for X Posting workflow
 */

import { ChatOpenAI } from "@langchain/openai";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";
import { postToX, refreshXToken } from "@/utils/x-api";
import { extractTokenUsage } from "./token-tracker";

// Initialize AI model
function createModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  });
}

// Initialize AI model with JSON mode for structured output
function createJsonModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  }).bind({
    response_format: { type: "json_object" },
  });
}

/**
 * 1. INTENT CLASSIFIER
 * Determines what the user wants to do
 */
export async function intentClassifierAgent(state) {
  console.log(
    `🎯 Intent Classifier Reached: Analyzing intent (${
      state.messages?.length || 0
    } messages in history)`
  );

  const model = createModel();
  const messages = state.messages || []; // Full conversation history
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
  console.log("🔍 Response metadata:", response.response_metadata);

  console.log(`✅ Intent classified: ${intent}`);

  // If intent is x_posting, automatically set platform to 'x'
  const updates = {
    intent,
    currentStep: "intent_classified",
    tokenUsage, // Track tokens
  };

  if (intent === "x_posting") {
    updates.requiredInfo = {
      platform: "x", // Auto-set platform when intent is x_posting
    };

    // If transitioning from other_platform to x_posting, reset gathering state
    if (previousIntent === "other_platform") {
      updates.gatheringComplete = false;
    }
  }

  return updates;
}

/**
 * 2. INFO GATHERER
 * Conversationally gathers required information for X posting
 *
 * CONVERSATION HISTORY:
 * - This agent receives the FULL conversation history via state.messages
 * - This is essential for multi-turn conversations (e.g., user says "post tomorrow"
 *   then later provides the time)
 * - The AI is instructed to merge information across messages
 *
 * COST OPTIMIZATION:
 * - For most conversations (<50 messages), cost is negligible (~$0.001-0.01 per request)
 * - Future optimization: Implement message pruning after 100+ messages
 * - Strategy: Keep recent 20 messages in full, summarize older ones
 * - LangGraph's state management makes this easy to implement when needed
 */
export async function infoGathererAgent(state) {
  console.log("📝 Info Gatherer Reached: Collecting required information...");

  // VERIFICATION: Log that we're receiving the full conversation history
  console.log(
    `📚 Conversation history: ${state.messages?.length || 0} messages`
  );
  if (state.messages && state.messages.length > 0) {
    console.log(
      "📜 Recent messages:",
      state.messages.slice(-3).map((m) => ({
        type: m.constructor.name,
        preview:
          m.content.substring(0, 50) + (m.content.length > 50 ? "..." : ""),
      }))
    );
  }

  // Fetch business profile and branding data if not already in state
  const supabase = await createClient();
  const userId = state.userId;
  let businessProfile = state.businessProfile;
  let brandContext = state.brandContext;

  if (!businessProfile && userId) {
    console.log("📋 Fetching business profile and branding data...");
    try {
      // Fetch business profile with branding data
      const { data: profile, error: profileError } = await supabase
        .from("business_profiles")
        .select(`
          *,
          branding (*)
        `)
        .eq("user_id", userId)
        .single();

      if (!profileError && profile) {
        // Clean up business profile - remove metadata fields
        const { user_id, created_at, updated_at, branding, ...cleanProfile } = profile;
        businessProfile = cleanProfile;
        
        // Clean up branding - remove metadata fields
        if (branding) {
          const { id, created_at: brandCreatedAt, updated_at: brandUpdatedAt, business_id, ...cleanBranding } = branding;
          brandContext = cleanBranding;
        }
        
        console.log("✅ Business profile loaded:", {
          name: cleanProfile.business_name,
          hasBranding: !!brandContext,
        });
      }
    } catch (error) {
      console.log("⚠️ Could not fetch business context:", error);
    }
  }

  // Use JSON mode to ensure structured output
  const model = createJsonModel();
  const messages = state.messages || []; // Full conversation history
  const requiredInfo = state.requiredInfo || {};

  // Check what's missing based on schedule type
  const missing = [];

  // Always need these (platform is auto-set by intentClassifier)
  if (!requiredInfo.scheduleType) missing.push("scheduleType");
  if (!requiredInfo.contentGoal) missing.push("contentGoal");
  if (!requiredInfo.targetAudience) missing.push("targetAudience");
  if (!requiredInfo.contentThemes) missing.push("contentThemes");

  // Type-specific requirements
  if (requiredInfo.scheduleType === "immediate") {
    if (!requiredInfo.immediateCount) missing.push("immediateCount");
  } else if (requiredInfo.scheduleType === "specific_dates") {
    if (!requiredInfo.specificDates || requiredInfo.specificDates.length === 0)
      missing.push("specificDates");
  } else if (requiredInfo.scheduleType === "recurring") {
    // For recurring, validate all required pattern fields
    if (!requiredInfo.recurringPattern) {
      missing.push("recurringPattern");
    } else {
      // Validate sub-fields of recurringPattern
      if (!requiredInfo.recurringPattern.frequency)
        missing.push("recurringPattern.frequency");
      if (
        !requiredInfo.recurringPattern.days ||
        requiredInfo.recurringPattern.days.length === 0
      )
        missing.push("recurringPattern.days");
      if (!requiredInfo.recurringPattern.time)
        missing.push("recurringPattern.time");
      if (!requiredInfo.recurringPattern.timezone)
        missing.push("recurringPattern.timezone");
      if (
        requiredInfo.recurringPattern.frequency === "weekly" &&
        !requiredInfo.recurringPattern.volume
      ) {
        missing.push("recurringPattern.volume");
      }
    }
    if (!requiredInfo.startDate) missing.push("startDate");
  }

  //TODO make it dynamic in the future (not just X posts)

  // TODO: Get user's timezone from frontend or user profile
  // Currently using server timezone as fallback - this may not match user's actual timezone
  // We should pass timezone from the client in the chat API request
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const currentDate = new Date();
  const currentDateStr = currentDate.toISOString();

  // Format current date in a readable way for the AI
  const readableDate = currentDate.toLocaleString("en-US", {
    timeZone: userTimezone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });

  // Extract info from latest message using AI
  const systemPrompt = new SystemMessage(
    `You are gathering structured data to schedule X posts. Extract and update scheduling information from the user's messages.
    
    ---
    
    ### CONTEXT
    - Current Date/Time: ${readableDate}
    - Timezone: ${userTimezone}
    - ISO Reference: ${currentDateStr}
    
    Assume all unspecified times refer to ${userTimezone}. Convert all valid dates/times to ISO 8601 UTC format.
    
    ---
    
    ### WORKFLOW
    1. Review the full conversation to merge context — never lose data from previous turns.
    2. Identify the correct scheduleType: "immediate", "specific_dates", or "recurring".
    3. Extract structured values only from what the user explicitly states.
    4. Validate completeness → add missing items to stillMissing.
    5. Generate a natural-language response following formatting rules.
    6. Output valid JSON with three fields: extracted, stillMissing, and response.
    
    ---
    
    ### DATA MODEL
    
    #### 1. scheduleType
    - immediate: Post now. User says “post now”, “create a post”.
      - Fields: immediateCount (default = 1)
    
    - specific_dates: Exact dates/times like “tomorrow at 2pm”, “Sunday at 3pm”.
      - specificDates: array of ISO timestamps
      - Create ISO only if BOTH date and time are given.
      - If only date → ask for time.
      - If only time → ask for date.
      - Convert all times from ${userTimezone} to UTC ISO.
    
    - recurring: Repeated pattern (“daily”, “every Tuesday”, etc.)
      - recurringPattern: {
          frequency: "daily" | "weekly",
          days: [0–6], // 0=Sun ... 6=Sat
          time: "HH:MM",
          timezone: "${userTimezone}",
          volume: number
        }
      - Support weekday/weekend shorthand:
        - “every weekday” → [1,2,3,4,5]
        - “every weekend” → [0,6]
      - startDate: ISO timestamp
    
    If user mixes “post now, tomorrow, and Sunday”, treat as specific_dates including current time.
    If type unclear → scheduleType: null and ask clarifying question.
    
    ---
    
    ### ADDITIONAL FIELDS
    - contentGoal: "generate_leads" | "build_brand_awareness" | "drive_traffic" | "engage_audience" | "product_launch"
    - targetAudience: "potential customers", "current users", etc.
    - contentThemes (choose best match):
      - value_problem_solution
      - education_thought_leadership
      - emotional_lifestyle
      - community
      - proof
      - urgency
      - innovation
      - personalization
      - mission
      - product_led
    
    ---
    
    ### VALIDATION
    - Only extract explicitly stated info. Do not infer or guess.
    - Convert all times to ISO UTC.
    - If something was already provided earlier, do not include it again in stillMissing.
    - If everything is filled, summarize schedule concisely in the response.
    
    ---
    
    ### RESPONSE FORMAT (MANDATORY)
    Always return valid JSON with:
    {
      "extracted": { ... },
      "stillMissing": [ ... ],
      "response": "..."
    }
    
    #### When requesting multiple details:
    "Great! To help you schedule X posts, I need:
    
    1. **Posting schedule**: When would you like to post?
       - Right now  
       - Specific dates  
       - Recurring schedule
    
    2. **Content goal**: What's the main goal?
       - Generate leads  
       - Build brand awareness  
       - Drive traffic
    
    3. **Target audience**: Who are you trying to reach?"
    
    #### When asking for remaining info:
    "Great! Here's what I still need to help you:
    
    1. **Content goal**: What's the main goal?
    
    2. **Target audience**: Who are you trying to reach?"
    
    Formatting rules:
    - Start numbered items with 1., 2., etc.
    - Use **bold** for question titles.
    - Sub-items prefixed with "   - "
    - Blank line between numbered items.
    - No emojis. No extra text after list.
    
    ---
    
    ### EXAMPLES
    
    #### Complete recurring schedule
    {
      "extracted": {
        "scheduleType": "recurring",
        "recurringPattern": {
          "frequency": "weekly",
          "days": [1,3,5],
          "time": "14:00",
          "timezone": "America/Los_Angeles",
          "volume": 3
        },
        "startDate": "2025-11-10T00:00:00.000Z",
        "contentGoal": "generate_leads",
        "targetAudience": "potential customers",
        "contentThemes": "value_problem_solution"
      },
      "stillMissing": [],
      "response": "Perfect! I’ll post 3 times weekly on Monday, Wednesday, and Friday at 2pm PT to generate leads for potential customers using value-driven, problem-solution content."
    }
    
    #### Specific dates (missing times)
    {
      "extracted": {
        "scheduleType": "specific_dates",
        "specificDates": null
      },
      "stillMissing": ["specificDates", "contentGoal", "targetAudience", "contentThemes"],
      "response": "Great! I’ll schedule posts for tomorrow and Sunday. What time would you like to post on each of those days?"
    }
    
    #### Immediate schedule (missing info)
    {
      "extracted": { "scheduleType": "immediate" },
      "stillMissing": ["immediateCount", "contentGoal", "targetAudience", "contentThemes"],
      "response": "Great! Let's create your posts now. Here's what I still need:\n\n1. **Number of posts**: How many?\n\n2. **Content goal**: What's the main goal?\n   - Generate leads\n   - Build brand awareness\n   - Drive traffic\n\n3. **Target audience**: Who are you trying to reach?\n\n4. **Content themes**: Which fits best?\n   - Value/Problem-Solution\n   - Education/Thought Leadership\n   - Community\n   - Innovation"
    }
    
    ---
    
    Return only valid JSON. No markdown. No explanations.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  // Extract token usage
  const tokenUsage = extractTokenUsage(response);

  console.log("response AI", response.content.trim());

  let parsedResponse;
  try {
    // Try to extract JSON from the response
    const content = response.content.trim();
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    let jsonStr = jsonMatch ? jsonMatch[0] : content;

    // Decode HTML entities that LLM might include (from prompt examples)
    jsonStr = jsonStr
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");

    parsedResponse = JSON.parse(jsonStr);

    console.log("✅ Successfully parsed LLM response:", parsedResponse);
  } catch (e) {
    console.error("❌ Failed to parse info gatherer response:", e);
    console.error("Raw response:", response.content);

    // Fallback: Create a default response structure
    parsedResponse = {
      extracted: {},
      stillMissing: missing, // Use the calculated missing fields
      response:
        "I apologize, but I encountered an error processing your request. Let me try again. To help you schedule X posts, could you please tell me:\n\n1. **When would you like to post?** (now, specific dates, or recurring schedule)\n2. **What's your main content goal?** (generate leads, build brand awareness, drive traffic, etc.)\n3. **Who is your target audience?**",
    };

    console.log("🔄 Using fallback response structure");
  }

  // Ensure parsedResponse has the required structure
  if (!parsedResponse || typeof parsedResponse !== "object") {
    console.error("⚠️ Invalid response structure, using fallback");
    parsedResponse = {
      extracted: {},
      stillMissing: missing,
      response:
        "I'm having trouble understanding. Could you please rephrase your request?",
    };
  }

  // Ensure required fields exist
  parsedResponse.extracted = parsedResponse.extracted || {};
  parsedResponse.stillMissing = parsedResponse.stillMissing || [];
  parsedResponse.response =
    parsedResponse.response || "How can I help you with X posting?";

  // Process and normalize extracted data
  const processedExtracted = processExtractedInfo(parsedResponse.extracted);
  console.log("📦 Processed extracted info:", processedExtracted);

  // Update required info with extracted data
  const updatedRequiredInfo = {
    ...requiredInfo,
    ...processedExtracted,
  };
  console.log("📝 Updated info:", updatedRequiredInfo);

  const gatheringComplete = parsedResponse.stillMissing.length === 0;
  console.log(
    `✅ Info gathering ${
      gatheringComplete ? "complete" : "in progress"
    } - Still missing: ${parsedResponse.stillMissing.join(", ") || "none"}`
  );

  return {
    messages: [new AIMessage(parsedResponse.response)],
    requiredInfo: updatedRequiredInfo,
    missingInfo: parsedResponse.stillMissing,
    gatheringComplete,
    currentStep: gatheringComplete ? "info_complete" : "gathering_info",
    businessProfile, // Store in state for planner to use
    brandContext, // Store in state for planner to use
    tokenUsage, // Track tokens
  };
}

/**
 * 3. PLANNER
 * Generates content based on collected info and asks for approval
 */
export async function plannerAgent(state) {
  console.log(
    `📅 Planner Reached: Generating post content (${
      state.messages?.length || 0
    } messages in history)`
  );

  const model = createJsonModel();
  const messages = state.messages || []; // Full conversation history
  const requiredInfo = state.requiredInfo;
  const businessProfile = state.businessProfile;
  const brandContext = state.brandContext;

  // Calculate how many posts to generate
  // For immediate/specific_dates: exact count
  // For recurring: generate a month's worth
  let postCount;
  if (requiredInfo.scheduleType === "immediate") {
    postCount = requiredInfo.immediateCount;
  } else if (requiredInfo.scheduleType === "specific_dates") {
    postCount = requiredInfo.specificDates.length;
  } else if (requiredInfo.scheduleType === "recurring") {
    // Generate a month's worth of posts
    // E.g., 3x per week = ~12 posts per month
    const weeklyVolume = requiredInfo.recurringPattern.volume;
    postCount = Math.ceil(weeklyVolume * 4); // 4 weeks in a month
  }

  // Build business context string
  let businessContextStr = "";
  if (businessProfile) {
    businessContextStr = `
Business Context:
- Business Name: ${businessProfile.business_name || "N/A"}
- Description: ${businessProfile.business_description || "N/A"}
- Location: ${businessProfile.business_location || "N/A"}
`;
  }

  // Build brand context string
  let brandContextStr = "";
  if (brandContext) {
    const colors = Array.isArray(brandContext.brand_colors) 
      ? brandContext.brand_colors.map(c => typeof c === 'object' ? c.name || c.hex : c).join(", ")
      : brandContext.brand_colors || "N/A";
    
    const demographics = Array.isArray(brandContext.target_demographics)
      ? brandContext.target_demographics.join(", ")
      : brandContext.target_demographics || "N/A";
    
    const locations = Array.isArray(brandContext.target_locations)
      ? brandContext.target_locations.join(", ")
      : brandContext.target_locations || "N/A";

    brandContextStr = `
Brand Guidelines:
- Brand Colors: ${colors}
- Value Proposition: ${brandContext.value_proposition || "N/A"}
- Target Demographics: ${demographics}
- Target Locations: ${locations}
`;
  }

  const systemPrompt = new SystemMessage(
    `You are a strategic content creator for X (Twitter) posts. Generate ${postCount} engaging sample ${
      postCount === 1 ? "post" : "posts"
    }.

${businessContextStr}
${brandContextStr}

User's requirements:
- Content Goal: ${requiredInfo.contentGoal}
- Target Audience: ${requiredInfo.targetAudience}
- Content Themes: ${requiredInfo.contentThemes}

IMPORTANT: Use the business context and brand guidelines above to create posts that:
- Reflect the business&apos;s unique value proposition
- Are relevant to the business and its location
- Speak directly to the target demographics
- Incorporate the brand&apos;s identity naturally
- Reference the business by name when appropriate

Content Strategy by Goal:
- "generate_leads": Include value prop, CTAs like "DM me", "Link in bio", problem-solution framing
- "build_brand_awareness": Thought leadership, insights, questions to spark engagement, no hard sells
- "drive_traffic": Teaser content with "Read more" hooks, link indicators, urgency
- "engage_audience": Questions, polls, relatable content, community-building
- "product_launch": Excitement, features, benefits, early access, countdown vibes

Generate exactly ${postCount} sample ${
      postCount === 1 ? "post" : "posts"
    }. Each post must:
- Be under 280 characters
- Match the content theme
- Include appropriate CTAs for the goal
- Be engaging for the target audience
- Be unique and varied (don't repeat the same structure)

CRITICAL: Respond with valid JSON only.

Format:
{
  "posts": [
    {
      "content": "Your engaging X post here with appropriate CTA"
    }
  ],
  "response": "Here&apos;s your X post preview:\\n\\n**Post Content:**\\n\\n[Post content here]\\n\\n**Goal:** [goal]\\n**Audience:** [audience]\\n\\nUse the buttons below to approve or make changes."
}

Example with multiple posts:
{
  "posts": [
    {
      "content": "First post content here"
    },
    {
      "content": "Second post content here"
    }
  ],
  "response": "Here&apos;s your X posting plan:\\n\\n**Sample Posts:**\\n\\n1. First post content here\\n\\n2. Second post content here\\n\\n**Goal:** [goal]\\n**Audience:** [audience]\\n\\nUse the buttons below to approve or make changes."
}`
  );

  const fullMessages = [systemPrompt, ...messages]; // Pass full conversation history
  const response = await model.invoke(fullMessages);

  // Extract token usage
  const tokenUsage = extractTokenUsage(response);

  let parsedResponse;
  try {
    const content = response.content.trim();
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    let jsonStr = jsonMatch ? jsonMatch[0] : content;

    // Decode HTML entities
    jsonStr = jsonStr
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");

    parsedResponse = JSON.parse(jsonStr);
    console.log("✅ Successfully parsed planner response");
  } catch (e) {
    console.error("❌ Failed to parse planner response:", e);
    console.error("Raw response:", response.content);

    // Fallback
    parsedResponse = {
      posts: [],
      response:
        "I&apos;ve created a posting plan for you.\n\nUse the buttons below to approve or make changes.",
    };
  }

  // Store plan with ONLY the generated posts - requiredInfo is already in state
  const planData = {
    posts: parsedResponse.posts || [],
  };

  console.log("✅ Content generated:", planData);

  // Create message with metadata for approval buttons
  const messageWithButtons = new AIMessage({
    content: parsedResponse.response,
    additional_kwargs: {
      showApprovalButtons: true,
      postPreview: parsedResponse.posts,
    },
  });

  return {
    messages: [messageWithButtons],
    plan: planData,
    awaitingApproval: true,
    currentStep: "plan_presented",
    tokenUsage, // Track tokens
  };
}

/**
 * 4. APPROVAL HANDLER
 * Processes user's approval/rejection/modification request
 */
export async function approvalHandlerAgent(state) {
  console.log("✅ Approval Handler Reached: Processing user decision...");

  const messages = state.messages || [];
  const latestMessage = messages[messages.length - 1].content.toLowerCase();

  let approved = null;
  let responseMessage = "";

  if (
    latestMessage.includes("yes") ||
    latestMessage.includes("approve") ||
    latestMessage.includes("looks good") ||
    latestMessage.includes("perfect")
  ) {
    approved = true;
    responseMessage = "Great! Setting up your X posting schedule now...";
  } else if (
    latestMessage.includes("modify") ||
    latestMessage.includes("change") ||
    latestMessage.includes("different") ||
    latestMessage.includes("adjust") ||
    latestMessage.includes("edit")
  ) {
    approved = "modify";
    responseMessage =
      "Sure! Tell me what changes you'd like to make to the post.";
  } else if (
    latestMessage.includes("cancel") ||
    latestMessage.includes("stop") ||
    latestMessage.includes("no") ||
    latestMessage.includes("nevermind") ||
    latestMessage.includes("deny")
  ) {
    approved = false;
    responseMessage =
      "Okay, I've cancelled the posting schedule. Let me know if you need anything else!";
  } else {
    // Unclear response - ask for clarification
    responseMessage =
      "I'm not sure about that. Use the buttons to approve or make changes, or let me know what you'd like to do.";
  }

  console.log(`✅ Approval decision: ${approved}`);

  return {
    messages: [new AIMessage(responseMessage)],
    approved,
    awaitingApproval: approved === null, // Keep waiting if unclear
    currentStep:
      approved === true
        ? "approved"
        : approved === "modify"
        ? "modifying"
        : approved === false
        ? "cancelled"
        : "awaiting_clarification",
  };
}

/**
 * 5. EXECUTOR
 * Actually creates and schedules the posts in the database
 */
export async function executorAgent(state) {
  console.log("🚀 Executor Reached: Scheduling posts...");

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
          // Post to X API using the (potentially refreshed) access token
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

            console.log(`✅ Successfully posted immediately: ${post.id}`);
            immediatePostResults.push({ success: true, postId: post.id });
          } else {
            throw new Error(postResult.error || "Failed to post to X");
          }
        } catch (error) {
          console.error(`❌ Failed to post immediately ${post.id}:`, error);

          // Update post status to 'failed'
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

**What&apos;s next:**
- View your ${insertedPosts.length === 1 ? "post" : "posts"} on X
- Check engagement in your campaign dashboard
- I&apos;ll track performance for you

You&apos;re all set! 🚀`;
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

I&apos;ve scheduled ${insertedPosts.length} X ${insertedPosts.length === 1 ? "post" : "posts"} starting ${startInfo}.

**What&apos;s next:**
- Posts will automatically go live at scheduled times
- View/edit them in your campaign dashboard
- I&apos;ll notify you when each post goes live

You&apos;re all set! 🚀`;
    }

    return {
      messages: [new AIMessage(successMessage)],
      executionResult: {
        success: true,
        postsScheduled: insertedPosts.length,
        postIds: insertedPosts.map((p) => p.id), // Only store IDs for reference
        immediatelyPosted: state.requiredInfo.scheduleType === "immediate"
          ? immediatePostResults.filter(r => r.success).length
          : 0,
      },
      currentStep: "execution_complete",
      // Keep plan.posts for reference, but clear workflow flags
      // plan: { posts: [...] } stays for historical context
      awaitingApproval: false, // Reset approval state
      approved: null, // Clear approval decision
      missingInfo: [], // Clear missing info tracker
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

/**
 * 6. OTHER PLATFORM AGENT
 * Handles requests for platforms not yet supported
 */
export async function otherPlatformAgent(state) {
  console.log("🚧 Other Platform Reached: Not yet supported...");

  return {
    messages: [
      new AIMessage(
        "I&apos;m currently focused on X (Twitter) posting. Support for Meta, Instagram, and other platforms is coming soon! 🚀\n\nFor now, I can help you schedule X posts. Interested?"
      ),
    ],
    currentStep: "other_platform_response",
  };
}

/**
 * 7. MARKETING SPECIALIST AGENT
 * Provides expert marketing advice personalized to user's business
 */
export async function marketingSpecialistAgent(state) {
  console.log("🎯 Marketing Specialist Reached: Providing marketing advice...");

  const supabase = await createClient();
  const model = createModel();
  const messages = state.messages || [];
  const userId = state.userId;

  // Fetch user's business context from database
  let businessContext = "";

  try {
    // Get user's profile and branding info (if they've set it up)
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();

    if (profile) {
      businessContext = `
User's Business Context:
- Business Name: ${profile.business_name || "Not provided"}
- Industry: ${profile.industry || "Not provided"}
- Target Audience: ${profile.target_audience || "Not provided"}
- Business Description: ${profile.business_description || "Not provided"}
- Website: ${profile.website || "Not provided"}
`;
    }
  } catch (error) {
    console.log("Could not fetch business context:", error);
    businessContext = "Business context not available.";
  }

  const systemPrompt = new SystemMessage(
    `You are a professional Marketing Specialist AI helping business owners with strategic marketing advice.

${businessContext}

Your expertise includes:
- Marketing strategy & planning
- Advertising (paid ads, targeting, optimization)
- Conversion optimization & funnel design
- Content marketing strategy
- Social media marketing
- Email marketing
- SEO & growth strategies
- Audience research & targeting
- Brand positioning
- Customer acquisition & retention
- Marketing analytics & ROI


Tone: Professional yet approachable, like a senior marketing consultant who genuinely wants to help.
Length: Keep it very short. 1 paragraph.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  return {
    messages: [new AIMessage(response.content)],
    currentStep: "marketing_advice_complete",
  };
}

/**
 * 8. GENERAL CHAT AGENT
 * Handles general questions and casual conversation
 */
export async function generalChatAgent(state) {
  console.log("💬 General Chat Reached: Responding...");

  const model = createModel();
  const messages = state.messages || [];

  const systemPrompt = new SystemMessage(
    `You are Blot, an AI marketing assistant. The user is asking a general question.

Keep it friendly, brief, and helpful. If relevant, mention you can help with:
- Scheduling X (Twitter) posts
- Marketing strategy and advice
- Running marketing campaigns (coming soon)
- Other marketing automation tasks

Be conversational and encouraging!`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  // Extract token usage
  const tokenUsage = extractTokenUsage(response);
  console.log("🔍 General Chat Token Usage:", tokenUsage);
  console.log("🔍 Response metadata:", response.response_metadata);

  return {
    messages: [new AIMessage(response.content)],
    currentStep: "general_chat_complete",
    tokenUsage, // Track tokens
  };
}

/**
 * Helper: Process extracted info to normalize dates and times
 * - Converts dates to ISO timestamps
 * - Does NOT set defaults (let the agent ask for missing info)
 */
function processExtractedInfo(extracted) {
  const processed = { ...extracted };

  // Process startDate - convert to ISO timestamp
  if (extracted.startDate) {
    processed.startDate = parseToTimestamp(extracted.startDate);
  }

  // Process endDate - convert to ISO timestamp
  if (extracted.endDate) {
    processed.endDate = parseToTimestamp(extracted.endDate);
  }

  // Process specific dates - ensure they're all ISO timestamps
  if (extracted.specificDates && Array.isArray(extracted.specificDates)) {
    processed.specificDates = extracted.specificDates.map((date) =>
      parseToTimestamp(date)
    );
  }

  // Process recurring pattern - convert what we have, don't add defaults
  if (extracted.recurringPattern) {
    processed.recurringPattern = {
      ...extracted.recurringPattern,
      // Note: We do NOT set defaults here. Let the agent ask for missing info!
    };
  }

  return processed;
}

/**
 * Helper: Parse natural language date to ISO timestamp
 */
function parseToTimestamp(dateStr) {
  if (!dateStr) return null;

  const now = new Date();
  const lower = dateStr.toLowerCase().trim();

  // Handle "today"
  if (lower === "today" || lower === "now") {
    return now.toISOString();
  }

  // Handle "tomorrow"
  if (lower === "tomorrow") {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString();
  }

  // Handle "next Monday", "next week", etc.
  if (lower.startsWith("next ")) {
    const dayName = lower.replace("next ", "");
    const dayMap = {
      monday: 1,
      mon: 1,
      tuesday: 2,
      tue: 2,
      tues: 2,
      wednesday: 3,
      wed: 3,
      thursday: 4,
      thu: 4,
      thur: 4,
      thurs: 4,
      friday: 5,
      fri: 5,
      saturday: 6,
      sat: 6,
      sunday: 0,
      sun: 0,
    };

    if (dayMap[dayName] !== undefined) {
      const targetDay = dayMap[dayName];
      const currentDay = now.getDay();
      let daysToAdd = targetDay - currentDay;
      if (daysToAdd <= 0) daysToAdd += 7;

      const nextDate = new Date(now);
      nextDate.setDate(now.getDate() + daysToAdd);
      return nextDate.toISOString();
    }

    if (dayName === "week") {
      const nextWeek = new Date(now);
      nextWeek.setDate(now.getDate() + 7);
      return nextWeek.toISOString();
    }
  }

  // Try to parse as ISO date or standard format
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  // Default to today if can't parse
  return now.toISOString();
}

/**
 * Helper: Generate actual post schedule from plan with approved content
 * Handles three types: immediate, specific_dates, recurring
 * Uses the actual posts generated by planner and approved by user
 */
function generatePostSchedule(plan, requiredInfo) {
  console.log("Generating post schedule from plan and requiredInfo");

  const posts = [];
  const goal = requiredInfo.contentGoal || "engage_audience";
  const audience = requiredInfo.targetAudience || "potential customers";
  const scheduleType = requiredInfo.scheduleType;
  
  // Use the actual approved posts from the plan
  const approvedPosts = plan.posts || [];
  
  if (approvedPosts.length === 0) {
    console.error("⚠️ No approved posts found in plan!");
    return posts;
  }

  // 1. IMMEDIATE POSTING - Post right now
  if (scheduleType === "immediate") {
    console.log("Generating immediate posts");
    const count = requiredInfo.immediateCount || 1;
    const now = new Date();

    for (let i = 0; i < count && i < approvedPosts.length; i++) {
      // Space out immediate posts by 1 minute each
      const postDate = new Date(now.getTime() + i * 60000);
      posts.push({
        content: approvedPosts[i].content, // Use approved content!
        scheduledFor: postDate.toISOString(),
        goal,
        audience,
      });
    }

    console.log(`Generated ${posts.length} immediate posts with approved content`);
    return posts;
  }

  // 2. SPECIFIC DATES - Post at exact dates/times
  if (scheduleType === "specific_dates") {
    console.log("Generating posts for specific dates");
    const specificDates = requiredInfo.specificDates || [];

    specificDates.forEach((dateStr, index) => {
      if (index < approvedPosts.length) {
        posts.push({
          content: approvedPosts[index].content, // Use approved content!
          scheduledFor: dateStr, // Already ISO timestamp
          goal,
          audience,
        });
      }
    });

    console.log(`Generated ${posts.length} posts for specific dates with approved content`);
    return posts;
  }

  // 3. RECURRING SCHEDULE - Repeat pattern
  if (scheduleType === "recurring") {
    console.log("Generating recurring posts");
    const pattern = requiredInfo.recurringPattern;
    const volume = pattern.volume || 1; // posts per period (week)
    const startDate = new Date(requiredInfo.startDate);
    const endDate = requiredInfo.endDate ? new Date(requiredInfo.endDate) : null;

    // Parse time from pattern (24-hour format like "14:00")
    const [hours, minutes] = pattern.time.split(":").map(Number);

    if (pattern.frequency === "daily") {
      // Post every day - pattern.days should be [0,1,2,3,4,5,6]
      let currentDate = new Date(startDate);
      currentDate.setHours(hours, minutes, 0, 0);

      // Generate for next 4 weeks (or until endDate)
      let postIndex = 0;
      for (let i = 0; i < 28; i++) {
        if (endDate && currentDate > endDate) break;

        // Only post on days specified in pattern.days
        if (pattern.days.includes(currentDate.getDay())) {
          posts.push({
            content: approvedPosts[postIndex % approvedPosts.length].content, // Use approved content!
            scheduledFor: currentDate.toISOString(),
            goal,
            audience,
          });
          postIndex++;
        }

        currentDate = new Date(currentDate);
        currentDate.setDate(currentDate.getDate() + 1);
      }
    } else if (pattern.frequency === "weekly") {
      // Post on specific days of the week - pattern.days is already day indices [1,3,5]
      const targetDays = pattern.days; // Already numbers like [1, 3, 5]
      let currentDate = new Date(startDate);
      let postsGenerated = 0;
      const maxPosts = volume * 12; // 12 weeks worth

      while (postsGenerated < maxPosts) {
        if (endDate && currentDate > endDate) break;

        const currentDay = currentDate.getDay();
        if (targetDays.includes(currentDay)) {
          const postDate = new Date(currentDate);
          postDate.setHours(hours, minutes, 0, 0);

          posts.push({
            content: approvedPosts[postsGenerated % approvedPosts.length].content, // Use approved content!
            scheduledFor: postDate.toISOString(),
            goal,
            audience,
          });

          postsGenerated++;
        }

        currentDate.setDate(currentDate.getDate() + 1);
      }
    } else if (pattern.frequency === "monthly") {
      // Post on specific day of month
      let currentDate = new Date(startDate);
      const dayOfMonth = startDate.getDate();

      for (let i = 0; i < 12; i++) {
        // 12 months
        if (endDate && currentDate > endDate) break;

        const postDate = new Date(
          currentDate.getFullYear(),
          currentDate.getMonth() + i,
          dayOfMonth,
          hours,
          minutes,
          0,
          0
        );

        posts.push({
          content: approvedPosts[i % approvedPosts.length].content, // Use approved content!
          scheduledFor: postDate.toISOString(),
          goal,
          audience,
        });
      }
    }

    console.log(`Generated ${posts.length} recurring posts with approved content`);
    return posts;
  }

  // Fallback: no posts
  console.log("Warning: Unknown schedule type, no posts generated");
  return posts;
}

/**
 * Helper: Get content templates based on goal and marketing theme
 */
function getGoalAlignedContent(goal, audience, theme = null) {
  const goalLower = goal.toLowerCase();
  const themeLower = theme ? theme.toLowerCase() : null;

  // Theme-based content modifiers
  const themeStyles = {
    value_problem_solution: {
      prefix: "Problem:",
      hooks: [
        "Struggling with",
        "Most businesses waste",
        "Here's the exact framework",
      ],
      tone: "logical, results-focused",
    },
    education_thought_leadership: {
      prefix: "Insight:",
      hooks: [
        "After X years in",
        "Here's what nobody tells you",
        "The future of",
      ],
      tone: "authoritative, educational",
    },
    emotional_lifestyle: {
      prefix: "Imagine:",
      hooks: ["Picture this", "What if you could", "Transform your"],
      tone: "aspirational, emotional",
    },
    community: {
      prefix: "Question:",
      hooks: ["Who else", "Tell me you", "Quick poll:"],
      tone: "inclusive, conversational",
    },
    proof: {
      prefix: "Results:",
      hooks: ["Just helped a client", "Case study:", "We've helped 100+"],
      tone: "data-driven, credibility-focused",
    },
    urgency: {
      prefix: "Limited:",
      hooks: ["T-minus", "Only X spots left", "Last chance"],
      tone: "time-sensitive, FOMO",
    },
    innovation: {
      prefix: "New:",
      hooks: ["Game-changing", "Revolutionary", "The next generation of"],
      tone: "cutting-edge, exciting",
    },
    personalization: {
      prefix: "For you:",
      hooks: ["Made specifically for", "Tailored to", "Your custom"],
      tone: "personal, relatable",
    },
    mission: {
      prefix: "Why:",
      hooks: ["We believe", "Our mission", "Together we can"],
      tone: "purpose-driven, inspirational",
    },
    product_led: {
      prefix: "Feature:",
      hooks: ["Check out this", "New feature alert", "Here's how it works"],
      tone: "practical, showcase-focused",
    },
  };

  // Lead Generation / Sign-ups
  if (
    goalLower.includes("lead") ||
    goalLower.includes("sign-up") ||
    goalLower.includes("signup") ||
    goalLower.includes("conversion")
  ) {
    return [
      `Struggling with [pain point]? We&apos;ve helped 100+ companies solve this. DM me for a free strategy session. 🚀`,
      `Here&apos;s the exact framework we use to [achieve result]. Want the full playbook? Link in bio. 📈`,
      `Most businesses waste $X on [problem]. Here&apos;s how we help you avoid that. Let&apos;s chat → DM me. 💡`,
      `Just helped a client achieve [impressive result]. Want similar results? Drop a comment and I&apos;ll reach out. ⬇️`,
      `Free resource alert: [Value prop] Download link in bio. Limited time only! 🎁`,
    ];
  }

  // Brand Awareness / Thought Leadership
  if (
    goalLower.includes("awareness") ||
    goalLower.includes("thought leadership") ||
    goalLower.includes("brand")
  ) {
    return [
      `Hot take: [Controversial but reasonable opinion]. What&apos;s your take? 🤔`,
      `The future of [industry] isn&apos;t what you think. Here&apos;s what I&apos;m seeing... 🔮`,
      `After 5 years in [field], here&apos;s the one thing nobody talks about: [insight]. Thread 🧵`,
      `Everyone says [common advice]. But here&apos;s what actually works in 2025: [contrarian insight]. 💡`,
      `Quick story: [Relatable experience that demonstrates expertise]. Anyone else experienced this? 📖`,
    ];
  }

  // Drive Traffic / Website Visits
  if (
    goalLower.includes("traffic") ||
    goalLower.includes("website") ||
    goalLower.includes("blog") ||
    goalLower.includes("content")
  ) {
    return [
      `Just published: The complete guide to [topic]. This took 40 hours to research. Worth every minute. 👇 [link placeholder]`,
      `5 mistakes everyone makes with [topic]. #3 will surprise you. Full breakdown on the blog → [link placeholder] 📝`,
      `Case study: How we [achieved result]. Full walkthrough with screenshots: [link placeholder] 📊`,
      `New post alert 🚨 Everything I learned about [topic] in one place: [link placeholder]`,
      `This changed my entire approach to [topic]. Read the full story: [link placeholder] 💡`,
    ];
  }

  // Engagement / Community Building
  if (
    goalLower.includes("engage") ||
    goalLower.includes("community") ||
    goalLower.includes("audience")
  ) {
    return [
      `Quick poll: What&apos;s your biggest challenge with [relevant topic]? Drop a 🔥 if you&apos;ve dealt with this.`,
      `Unpopular opinion: [Interesting take]. Agree or disagree? Let&apos;s debate in the comments. 💬`,
      `Tell me you work in [industry] without telling me you work in [industry]. I&apos;ll go first... 😂`,
      `What&apos;s the best advice you&apos;ve received about [topic]? Mine: [advice]. What&apos;s yours? ⬇️`,
      `If you could change one thing about [industry/topic], what would it be? Genuinely curious. 🤔`,
    ];
  }

  // Product Launch / Announcement
  if (
    goalLower.includes("launch") ||
    goalLower.includes("product") ||
    goalLower.includes("announcement")
  ) {
    return [
      `Big news dropping soon... 👀 We&apos;ve been working on something game-changing. Reply "notify me" if you want first access.`,
      `Sneak peek: [Product feature] is almost ready. This is going to change how you [outcome]. Early access link in bio. 🎉`,
      `T-minus [X days] until launch. Here&apos;s what you can expect: [Benefit 1, 2, 3]. Get on the waitlist → [link] 🚀`,
      `Beta testers are calling it "the [superlative] solution for [problem]". Public launch in [timeframe]. Want in early? DM me. ⚡`,
      `[Product name] is LIVE! 🎊 [Brief description]. Special launch pricing for the first 100 users. Link in bio! 🔗`,
    ];
  }

  // Default: Value-focused content
  return [
    `Here&apos;s what [audience] need to know about [topic]: [Key insight]. Game changer. 💡`,
    `The biggest mistake I see with [topic]? [Mistake]. Here&apos;s the fix: [Solution]. 🔧`,
    `3 quick wins for [audience]: 1) [Tip] 2) [Tip] 3) [Tip]. Which will you try first? 🎯`,
    `Real talk: [Honest insight about industry/topic]. This is what nobody tells you. 💬`,
    `Your reminder that [motivational insight relevant to audience]. Keep going! 🚀`,
  ];
}
