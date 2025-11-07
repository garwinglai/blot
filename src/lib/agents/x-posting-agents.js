/**
 * Agent implementations for X Posting workflow
 */

import { ChatOpenAI } from "@langchain/openai";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";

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
    response_format: { type: "json_object" },
  });
}

/**
 * 1. INTENT CLASSIFIER
 * Determines what the user wants to do
 */
export async function intentClassifierAgent(state) {
  console.log("🎯 Intent Classifier: Analyzing user intent...");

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

  console.log(`✅ Intent classified: ${intent}`);

  // If intent is x_posting, automatically set platform to 'x'
  const updates = {
    intent,
    currentStep: "intent_classified",
  };

  if (intent === "x_posting") {
    updates.requiredInfo = {
      platform: "x", // Auto-set platform when intent is x_posting
    };

    // If transitioning from other_platform to x_posting, reset gathering state
    if (previousIntent === "other_platform") {
      console.log("🔄 Transitioning from other_platform to x_posting");
      updates.gatheringComplete = false;
    }
  }

  return updates;
}

/**
 * Helper: Simple keyword-based extraction when JSON parsing fails
 * IMPORTANT: Only extract when explicitly stated - DO NOT infer or assume
 */
function simpleExtraction(text, currentInfo) {
  const extracted = {};
  const lower = text.toLowerCase();

  // Extract scheduleType - only if explicitly stated
  if (!currentInfo.scheduleType) {
    if (
      lower.includes("right now") ||
      lower.includes("immediately") ||
      lower.includes("post now")
    ) {
      extracted.scheduleType = "immediate";
      // Default to 1 post if not specified
      if (!currentInfo.immediateCount) {
        extracted.immediateCount = 1;
      }
    } else if (
      lower.includes("specific date") ||
      lower.includes("specific time")
    ) {
      extracted.scheduleType = "specific_dates";
    } else if (
      lower.includes("daily") ||
      lower.includes("weekly") ||
      lower.includes("every day") ||
      lower.includes("every week") ||
      lower.includes("recurring")
    ) {
      extracted.scheduleType = "recurring";
    }
  }

  // Extract contentGoal - ONLY if user explicitly states the goal
  if (!currentInfo.contentGoal) {
    // Must be very explicit - don't infer from context
    if (
      lower.includes("generate leads") ||
      lower.includes("get leads") ||
      lower.includes("lead generation")
    ) {
      extracted.contentGoal = "generate_leads";
    } else if (
      lower.includes("brand awareness") ||
      lower.includes("build awareness") ||
      lower.includes("increase awareness")
    ) {
      extracted.contentGoal = "build_brand_awareness";
    } else if (
      lower.includes("drive traffic") ||
      lower.includes("get traffic") ||
      lower.includes("website traffic")
    ) {
      extracted.contentGoal = "drive_traffic";
    } else if (
      lower.includes("engage audience") ||
      lower.includes("engagement") ||
      lower.includes("build community")
    ) {
      extracted.contentGoal = "engage_audience";
    } else if (
      lower.includes("product launch") ||
      lower.includes("launch announcement")
    ) {
      extracted.contentGoal = "product_launch";
    }
    // If none of the above explicit phrases, leave as null - don't assume
  }

  // Extract targetAudience - only if explicitly stated
  if (!currentInfo.targetAudience) {
    if (
      lower.includes("potential customers") ||
      lower.includes("prospective customers")
    ) {
      extracted.targetAudience = "potential customers";
    } else if (
      lower.includes("current users") ||
      lower.includes("existing users") ||
      lower.includes("existing customers")
    ) {
      extracted.targetAudience = "current users";
    } else if (
      lower.includes("industry peers") ||
      lower.includes("other founders") ||
      lower.includes("industry professionals")
    ) {
      extracted.targetAudience = "industry peers";
    }
    // If not explicitly stated, leave as null
  }

  // Extract immediateCount for immediate posting
  if (
    extracted.scheduleType === "immediate" ||
    currentInfo.scheduleType === "immediate"
  ) {
    const countMatch = text.match(/(\d+)\s*(post|tweet)/i);
    if (countMatch) {
      extracted.immediateCount = parseInt(countMatch[1]);
    }
  }

  return extracted;
}

/**
 * Helper: Generate user-friendly prompt for missing information
 */
function generateMissingInfoPrompt(missing) {
  if (missing.length === 0) {
    return "Great! I have all the information I need.";
  }

  const prompts = {
    scheduleType:
      "**Posting schedule**: When would you like to post?\n   - Right now\n   - Specific dates\n   - Recurring schedule",
    immediateCount:
      "**Number of posts**: How many posts should I create right now?",
    specificDates:
      "**Specific dates**: What dates and times should I post?\n   - Example: 'Nov 10 at 2pm, Nov 15 at 9am'",
    "recurringPattern.frequency": "**Frequency**: How often? (daily or weekly)",
    "recurringPattern.days":
      "**Days**: Which days?\n   - Example: 'Monday and Wednesday' or 'weekdays'",
    "recurringPattern.time":
      "**Time**: What time should I post?\n   - Example: '2pm' or '9:00 AM'",
    "recurringPattern.timezone":
      "**Timezone**: What's your timezone?\n   - Example: 'America/Los_Angeles' or 'EST'",
    "recurringPattern.volume": "**Posts per week**: How many posts per week?",
    recurringPattern:
      "**Recurring schedule**: Tell me the frequency (daily/weekly), days, and time",
    startDate:
      "**Start date**: When should I start posting?\n   - Example: 'tomorrow', 'Nov 10', 'next Monday'",
    contentGoal:
      "**Content goal**: What's the main goal?\n   - Generate leads\n   - Build brand awareness\n   - Drive traffic\n   - Engage audience\n   - Product launch",
    targetAudience:
      "**Target audience**: Who are you trying to reach?\n   - Example: potential customers, current users, industry peers",
    contentThemes:
      "**Content themes**: What marketing theme fits best?\n   - Value/Problem-Solution (logic-driven)\n   - Education/Thought Leadership (trust-building)\n   - Emotional/Lifestyle (aspirational)\n   - Community (belonging)\n   - Proof (social proof, testimonials)\n   - Urgency (FOMO, limited time)\n   - Innovation (curiosity, cutting-edge)\n   - Personalization (connection)\n   - Mission (cause-driven)\n   - Product-Led (feature showcase)",
  };

  // Check if this is initial ask or follow-up
  const isInitialAsk = missing.length >= 4; // Likely first time if missing most info
  const header = isInitialAsk
    ? "Great! To help you schedule X posts, I need:\n\n"
    : "Great! Here's what I still need to help you:\n\n";

  let responseText = header;

  missing.forEach((item, index) => {
    const prompt = prompts[item] || `${item}`;
    responseText += `${index + 1}. ${prompt}\n\n`;
  });

  return responseText.trim();
}

/**
 * 2. INFO GATHERER
 * Conversationally gathers required information for X posting
 */
export async function infoGathererAgent(state) {
  console.log("📝 Info Gatherer: Collecting required information...");

  // Use JSON mode to ensure structured output
  const model = createJsonModel();
  const messages = state.messages || [];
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

  // Extract info from latest message using AI
  const systemPrompt = new SystemMessage(
    `You are gathering information for scheduling X posts. Extract structured data from the user's message.

Current state:
- Platform: ${requiredInfo.platform || "unknown"}
- Schedule Type: ${requiredInfo.scheduleType || "unknown"}
- Content Goal: ${requiredInfo.contentGoal || "unknown"}
- Target Audience: ${requiredInfo.targetAudience || "unknown"}
- Content Themes: ${requiredInfo.contentThemes || "unknown"}
${
  requiredInfo.scheduleType === "immediate"
    ? `- Immediate Count: ${requiredInfo.immediateCount || "unknown"}`
    : ""
}
${
  requiredInfo.scheduleType === "specific_dates"
    ? `- Specific Dates: ${JSON.stringify(requiredInfo.specificDates || [])}`
    : ""
}
${
  requiredInfo.scheduleType === "recurring"
    ? `- Recurring Pattern: ${JSON.stringify(
        requiredInfo.recurringPattern || {}
      )}
- Start Date: ${requiredInfo.startDate || "unknown"}`
    : ""
}

Missing information: ${missing.join(", ")}

There are 3 types of posting schedules:
1. **Immediate** - Post right now (user says "post now", "create a post", "post immediately")
2. **Specific Dates** - Post at exact dates/times (user says "post on Nov 10 at 2pm", "post tomorrow at 9am and Friday at 3pm")
3. **Recurring** - Repeat pattern (user says "post every Tuesday", "post 3 times a week", "post daily") Right now, only offer daily or weekly. Monthly is not supported, so let the user know if the users asks for monthly repeats.

From the user's latest message, extract:

1. **scheduleType**: "immediate", "specific_dates", or "recurring"

2. **For immediate**: 
   - immediateCount: how many posts (default to 1 if not specified)

3. **For specific_dates**:
   - specificDates: array of ISO timestamps

4. **For recurring**:
   - recurringPattern: {frequency: "daily"|"weekly", days: [0,1,2,3,4,5,6], time: "14:00", timezone: "America/Los_Angeles", volume: 3}
     * days: array of day indices (0=Sunday, 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday)
     * time: 24-hour format like "14:00" (convert from user's request like "2pm" -> "14:00")
     * volume: total posts per week (e.g., 3 posts per week on Mon/Wed/Fri)
     * For daily: days should be [0,1,2,3,4,5,6] (all days)
     * For weekly: days should be specific days like [1,3,5] (Mon, Wed, Fri)
   - startDate: ISO timestamp when to start

5. **Always need**:
   - contentGoal: "generate_leads", "build_brand_awareness", "drive_traffic", "engage_audience", "product_launch"
   - targetAudience: "potential customers", "current users", etc.
   - contentThemes: Marketing theme from these options:
     * "value_problem_solution" - Logic-driven (B2B, SaaS)
     * "education_thought_leadership" - Trust-building (high-consideration products)
     * "emotional_lifestyle" - Aspirational (consumer brands)
     * "community" - Belonging (startups, creators)
     * "proof" - Social proof, testimonials (mature products)
     * "urgency" - FOMO, limited time (launches, offers)
     * "innovation" - Curiosity, cutting-edge (tech, AI, disruptive)
     * "personalization" - Connection (early-stage, small biz)
     * "mission" - Cause-driven (purpose-driven orgs)
     * "product_led" - Feature showcase (visual, tech-heavy tools)

IMPORTANT: 
- All dates/times must be ISO timestamps
- Respond with valid JSON only. No markdown.
- If user asks for recommendations, provide strategic suggestions in your response
- CRITICAL: Only extract information that is EXPLICITLY stated by the user. DO NOT infer, assume, or guess values. If unsure, leave as null and ask.

**RESPONSE FORMATTING** - CRITICAL:
Your "response" field MUST use this exact numbered list format (NO emojis, NO variations):

REQUIRED FORMAT when asking for multiple items:
"Great! To help you schedule X posts, I need:

1. **Posting schedule**: When would you like to post?
   - Right now
   - Specific dates  
   - Recurring schedule

2. **Content goal**: What's the main goal?
   - Generate leads
   - Build brand awareness
   - Drive traffic

3. **Target audience**: Who are you trying to reach?
   - Example: potential customers, current users"

REQUIRED FORMAT when asking for remaining items:
"Great! Here's what I still need to help you:

1. **Content goal**: What's the main goal?

2. **Target audience**: Who are you trying to reach?"

FORMATTING RULES (MANDATORY):
- Start each item with "1.", "2.", "3." etc.
- Use **bold** for the question title
- Add blank line between each numbered item
- Sub-items use "   -" (3 spaces then dash)
- NO emojis anywhere
- NO text after the list

IMPORTANT: Only extract information that is EXPLICITLY stated by the user. DO NOT infer, assume, or guess values.

Format Example:
{
  "extracted": {
    "scheduleType": "recurring",
    "recurringPattern": {
      "frequency": "weekly",
      "days": [1, 3, 5],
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
  "response": "Perfect! I'll post 3 times weekly on Monday, Wednesday, and Friday at 2pm PT to generate leads for potential customers using value-driven, problem-solution content."
}

Example when information is still missing:
{
  "extracted": {
    "scheduleType": "immediate"
  },
  "stillMissing": ["immediateCount", "contentGoal", "targetAudience", "contentThemes"],
  "response": "Great! Let's create some X posts right now. Here's what I still need to help you:\\n\\n1. **Number of posts**: How many posts should I create?\\n\\n2. **Content goal**: What's the main goal?\\n   - Generate leads\\n   - Build brand awareness\\n   - Drive traffic\\n\\n3. **Target audience**: Who are you trying to reach?\\n\\n4. **Content themes**: What marketing theme fits best?\\n   - Value/Problem-Solution\\n   - Education/Thought Leadership\\n   - Community\\n   - Innovation"
}

If asking for recommendations, suggest optimial advice based on target audience, goals, and location.

CRITICAL: Your entire response must be a valid JSON object with the three fields: "extracted", "stillMissing", and "response". 
The "response" field contains your natural language message to the user.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  console.log("response AI", response);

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
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
    
    parsedResponse = JSON.parse(jsonStr);

    console.log("✅ Successfully parsed LLM response:", parsedResponse);
  } catch (e) {
    console.error("❌ Failed to parse info gatherer response:", e);
    console.error("Raw response:", response.content);

    // Try simple keyword extraction as fallback
    const simpleExtracted = simpleExtraction(response.content, requiredInfo);
    console.log("🔄 Attempting simple extraction:", simpleExtracted);

    // Generate structured fallback based on what's actually missing AFTER simple extraction
    const updatedMissing = missing.filter((field) => {
      if (field.includes(".")) {
        const [parent, child] = field.split(".");
        return !simpleExtracted[parent]?.[child];
      }
      return !simpleExtracted[field];
    });

    const fallbackResponse = generateMissingInfoPrompt(
      updatedMissing.length > 0 ? updatedMissing : missing
    );

    parsedResponse = {
      extracted: simpleExtracted,
      stillMissing: updatedMissing.length > 0 ? updatedMissing : missing,
      response: fallbackResponse,
    };
  }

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
  };
}

/**
 * 3. PLANNER
 * Generates a detailed posting schedule with content
 */
export async function plannerAgent(state) {
  console.log("📅 Planner: Generating posting schedule...");

  const model = createJsonModel();
  const requiredInfo = state.requiredInfo;

  // Build schedule description based on type
  let scheduleDescription = "";
  let postCount = 0;
  
  if (requiredInfo.scheduleType === "immediate") {
    postCount = requiredInfo.immediateCount || 1;
    scheduleDescription = `Post ${postCount} ${postCount === 1 ? 'time' : 'times'} immediately`;
  } else if (requiredInfo.scheduleType === "specific_dates") {
    postCount = requiredInfo.specificDates?.length || 0;
    scheduleDescription = `Post on ${postCount} specific dates`;
  } else if (requiredInfo.scheduleType === "recurring") {
    const pattern = requiredInfo.recurringPattern;
    postCount = pattern?.volume || 3;
    const daysOfWeek = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const dayNames = pattern?.days?.map(d => daysOfWeek[d]).join(", ") || "specified days";
    scheduleDescription = `Post ${postCount} times ${pattern?.frequency || 'weekly'} on ${dayNames} at ${pattern?.time || 'TBD'}`;
  }

  const systemPrompt = new SystemMessage(
    `You are a strategic content planner for X (Twitter) posts. Create goal-driven sample posts.

User requirements:
- Schedule Type: ${requiredInfo.scheduleType}
- Schedule: ${scheduleDescription}
- Content Goal: ${requiredInfo.contentGoal}
- Target Audience: ${requiredInfo.targetAudience}
- Content Themes: ${requiredInfo.contentThemes}
- Start Date: ${requiredInfo.startDate || "Right now"}

Content Strategy by Goal:
- "generate_leads": Include value prop, CTAs like "DM me", "Link in bio", problem-solution framing
- "build_brand_awareness": Thought leadership, insights, questions to spark engagement, no hard sells
- "drive_traffic": Teaser content with "Read more" hooks, link indicators, urgency
- "engage_audience": Questions, polls, relatable content, community-building
- "product_launch": Excitement, features, benefits, early access, countdown vibes

Content Themes:
- "value_problem_solution": Focus on pain points and solutions
- "education_thought_leadership": Share expertise and insights
- "emotional_lifestyle": Aspirational, lifestyle content
- "community": Build belonging and connection
- "proof": Social proof, testimonials, results
- "urgency": FOMO, limited time, act now
- "innovation": Cutting-edge, curiosity-driven
- "personalization": Personal connection and relatability
- "mission": Cause-driven, purpose-focused
- "product_led": Feature showcase, visual demos

Generate ${postCount} sample posts optimized for their goal. Each post must:
- Be under 280 characters
- Match the content theme
- Include appropriate CTAs for the goal
- Be engaging for the target audience

CRITICAL: Respond with valid JSON only.

RESPONSE FORMATTING - CRITICAL:
Your "response" field must be clean and organized with proper spacing.

Format:
{
  "posts": [
    {
      "content": "Your engaging X post here with appropriate CTA",
      "scheduledFor": "immediately" or ISO timestamp
    }
  ],
  "response": "Great! Here's your X posting plan:\\n\\n**Post Content:**\\n\\n[Post content here]\\n\\n**Details:**\\n- Goal: [goal]\\n- Audience: [audience]\\n- Schedule: [schedule]\\n\\nUse the buttons below to approve or make changes."
}

Example for immediate posting:
{
  "posts": [
    {
      "content": "🚀 College students! Get 50% off premium study tools this week only. Don't miss out → [link] #StudentDeals #LimitedTime",
      "scheduledFor": "immediately"
    }
  ],
  "response": "Great! Here's your X posting plan:\\n\\n**Post Content:**\\n\\n🚀 College students! Get 50% off premium study tools this week only. Don't miss out → [link] #StudentDeals #LimitedTime\\n\\n**Details:**\\n- Goal: drive_traffic\\n- Audience: college students\\n- Schedule: 1 post immediately\\n\\nUse the buttons below to approve or make changes."
}

Example for multiple posts:
{
  "posts": [
    {
      "content": "Post 1 content here",
      "scheduledFor": "2025-11-10T14:00:00.000Z"
    },
    {
      "content": "Post 2 content here", 
      "scheduledFor": "2025-11-12T14:00:00.000Z"
    }
  ],
  "response": "Great! Here's your X posting plan:\\n\\n**Sample Posts:**\\n\\n1. Post 1 content here\\n\\n2. Post 2 content here\\n\\n**Details:**\\n- Goal: [goal]\\n- Audience: [audience]\\n- Schedule: [schedule]\\n\\nUse the buttons below to approve or make changes."
}`
  );

  const response = await model.invoke([systemPrompt]);

  let parsedResponse;
  try {
    const content = response.content.trim();
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    let jsonStr = jsonMatch ? jsonMatch[0] : content;
    
    // Decode HTML entities
    jsonStr = jsonStr
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
    
    parsedResponse = JSON.parse(jsonStr);
    console.log("✅ Successfully parsed planner response");
  } catch (e) {
    console.error("❌ Failed to parse planner response:", e);
    console.error("Raw response:", response.content);
    
    // Fallback
    parsedResponse = {
      posts: [],
      response: "I've created a posting plan for you.\n\nUse the buttons below to approve or make changes."
    };
  }

  // Generate structured plan for execution
  const planData = {
    scheduleType: requiredInfo.scheduleType,
    immediateCount: requiredInfo.immediateCount,
    specificDates: requiredInfo.specificDates,
    recurringPattern: requiredInfo.recurringPattern,
    startDate: requiredInfo.startDate,
    endDate: requiredInfo.endDate,
    contentGoal: requiredInfo.contentGoal,
    targetAudience: requiredInfo.targetAudience,
    contentThemes: requiredInfo.contentThemes,
    posts: parsedResponse.posts || [],
  };

  console.log("✅ Plan generated:", planData);

  // Create message with metadata for buttons
  const messageWithButtons = new AIMessage({
    content: parsedResponse.response,
    additional_kwargs: {
      showApprovalButtons: true,
      postPreview: parsedResponse.posts
    }
  });

  return {
    messages: [messageWithButtons],
    plan: planData,
    awaitingApproval: true,
    currentStep: "plan_presented",
  };
}

/**
 * 4. APPROVAL HANDLER
 * Processes user's approval/rejection/modification request
 */
export async function approvalHandlerAgent(state) {
  console.log("✅ Approval Handler: Processing user decision...");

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
    responseMessage = "Sure! Tell me what changes you'd like to make to the post.";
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
  console.log("🚀 Executor: Scheduling posts...");

  const supabase = await createClient();
  const userId = state.userId;
  const campaignId = state.campaignId;
  const plan = state.plan;

  try {
    // Check if user has X connected
    const { data: integration, error: integrationError } = await supabase
      .from("user_integrations")
      .select("*")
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

    // Generate posting schedule
    const scheduledPosts = generatePostSchedule(plan);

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

    const successMessage = `✅ **Schedule Activated!**

I&apos;ve scheduled ${insertedPosts.length} X posts starting ${plan.startDate}.

**What&apos;s next:**
- Posts will automatically go live at scheduled times
- View/edit them in your campaign dashboard
- I&apos;ll notify you when each post goes live

You&apos;re all set! 🚀`;

    return {
      messages: [new AIMessage(successMessage)],
      executionResult: {
        success: true,
        postsScheduled: insertedPosts.length,
        posts: insertedPosts,
      },
      currentStep: "execution_complete",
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
  console.log("🚧 Other Platform: Not yet supported...");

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
  console.log("🎯 Marketing Specialist: Providing marketing advice...");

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
  console.log("💬 General Chat: Responding...");

  const model = createModel();
  const messages = state.messages || [];

  const systemPrompt = new SystemMessage(
    `You are Lumi, an AI marketing assistant. The user is asking a general question.

Keep it friendly, brief, and helpful. If relevant, mention you can help with:
- Scheduling X (Twitter) posts
- Marketing strategy and advice
- Running marketing campaigns (coming soon)
- Other marketing automation tasks

Be conversational and encouraging!`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  return {
    messages: [new AIMessage(response.content)],
    currentStep: "general_chat_complete",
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
 * Helper: Generate actual post schedule from plan with goal-aligned content
 * Handles three types: immediate, specific_dates, recurring
 */
function generatePostSchedule(plan) {
  console.log("Generating goal-driven post schedule from plan:", plan);

  const posts = [];
  const goal = plan.contentGoal || "engage_audience";
  const audience = plan.targetAudience || "potential customers";
  const theme = plan.contentThemes || null;
  const scheduleType = plan.scheduleType;

  // Generate goal and theme-specific content templates
  const contentTemplates = getGoalAlignedContent(goal, audience, theme);

  // 1. IMMEDIATE POSTING - Post right now
  if (scheduleType === "immediate") {
    console.log("Generating immediate posts");
    const count = plan.immediateCount || 1;
    const now = new Date();

    for (let i = 0; i < count; i++) {
      // Space out immediate posts by 1 minute each
      const postDate = new Date(now.getTime() + i * 60000);
      posts.push({
        content: contentTemplates[i % contentTemplates.length],
        scheduledFor: postDate.toISOString(),
        goal,
        audience,
      });
    }

    console.log(`Generated ${posts.length} immediate posts`);
    return posts;
  }

  // 2. SPECIFIC DATES - Post at exact dates/times
  if (scheduleType === "specific_dates") {
    console.log("Generating posts for specific dates");
    const specificDates = plan.specificDates || [];

    specificDates.forEach((dateStr, index) => {
      posts.push({
        content: contentTemplates[index % contentTemplates.length],
        scheduledFor: dateStr, // Already ISO timestamp
        goal,
        audience,
      });
    });

    console.log(`Generated ${posts.length} posts for specific dates`);
    return posts;
  }

  // 3. RECURRING SCHEDULE - Repeat pattern
  if (scheduleType === "recurring") {
    console.log("Generating recurring posts");
    const pattern = plan.recurringPattern;
    const volume = pattern.volume || 1; // posts per period (week)
    const startDate = new Date(plan.startDate);
    const endDate = plan.endDate ? new Date(plan.endDate) : null;

    // Parse time from pattern (24-hour format like "14:00")
    const [hours, minutes] = pattern.time.split(":").map(Number);

    if (pattern.frequency === "daily") {
      // Post every day - pattern.days should be [0,1,2,3,4,5,6]
      let currentDate = new Date(startDate);
      currentDate.setHours(hours, minutes, 0, 0);

      // Generate for next 4 weeks (or until endDate)
      for (let i = 0; i < 28; i++) {
        if (endDate && currentDate > endDate) break;

        // Only post on days specified in pattern.days
        if (pattern.days.includes(currentDate.getDay())) {
          posts.push({
            content: contentTemplates[i % contentTemplates.length],
            scheduledFor: currentDate.toISOString(),
            goal,
            audience,
          });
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
            content: contentTemplates[postsGenerated % contentTemplates.length],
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
          content: contentTemplates[i % contentTemplates.length],
          scheduledFor: postDate.toISOString(),
          goal,
          audience,
        });
      }
    }

    console.log(`Generated ${posts.length} recurring posts`);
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
