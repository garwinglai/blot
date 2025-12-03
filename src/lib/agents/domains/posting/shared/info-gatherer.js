/**
 * Info Gatherer Agent for Social Posting
 * 
 * Conversationally gathers required information for scheduling posts.
 * Works across all platforms (X, LinkedIn, Meta, etc.)
 */

import { createJsonModel } from "../../../core/models.js";
import { extractTokenUsage } from "../../../core/token-tracker.js";
import { getUserTimezone, formatReadableDate } from "../../../core/utils.js";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";

/**
 * Info Gatherer Agent
 * Collects required information for scheduling posts
 */
export async function infoGathererAgent(state) {
  console.log("📝 Info Gatherer Reached: Collecting required information...");

  console.log(
    `📚 Conversation history: ${state.messages?.length || 0} messages`
  );

  // Fetch business profile and branding data if not already in state
  const supabase = await createClient();
  const userId = state.userId;
  let businessProfile = state.businessProfile;
  let brandContext = state.brandContext;

  if (!businessProfile && userId) {
    console.log("📋 Fetching business profile and branding data...");
    try {
      const { data: profile, error: profileError } = await supabase
        .from("business_profiles")
        .select(`
          *,
          branding (*)
        `)
        .eq("user_id", userId)
        .single();

      if (!profileError && profile) {
        const { user_id, created_at, updated_at, branding, ...cleanProfile } = profile;
        businessProfile = cleanProfile;
        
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

  const model = createJsonModel();
  const messages = state.messages || [];
  const requiredInfo = state.requiredInfo || {};
  const platform = requiredInfo.platform || 'x';

  // Check what's missing based on schedule type
  const missing = [];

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
    if (!requiredInfo.recurringPattern) {
      missing.push("recurringPattern");
    } else {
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

  const userTimezone = getUserTimezone();
  const currentDate = new Date();
  const currentDateStr = currentDate.toISOString();
  const readableDate = formatReadableDate(currentDate, userTimezone);

  // Platform-specific constraints
  const platformConstraints = {
    x: { maxLength: 280, name: "X (Twitter)" },
    linkedin: { maxLength: 3000, name: "LinkedIn" },
    meta: { maxLength: 63206, name: "Meta/Facebook" },
    instagram: { maxLength: 2200, name: "Instagram" },
  };
  
  const platformInfo = platformConstraints[platform] || platformConstraints.x;

  const systemPrompt = new SystemMessage(
    `You are gathering structured data to schedule ${platformInfo.name} posts. Extract and update scheduling information from the user's messages.
    
    ---
    
    ### CONTEXT
    - Platform: ${platformInfo.name} (max ${platformInfo.maxLength} characters)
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
    - immediate: Post now. User says "post now", "create a post".
      - Fields: immediateCount (default = 1)
    
    - specific_dates: Exact dates/times like "tomorrow at 2pm", "Sunday at 3pm".
      - specificDates: array of ISO timestamps
      - Create ISO only if BOTH date and time are given.
      - If only date → ask for time.
      - If only time → ask for date.
      - Convert all times from ${userTimezone} to UTC ISO.
    
    - recurring: Repeated pattern ("daily", "every Tuesday", etc.)
      - recurringPattern: {
          frequency: "daily" | "weekly",
          days: [0–6], // 0=Sun ... 6=Sat
          time: "HH:MM",
          timezone: "${userTimezone}",
          volume: number
        }
      - Support weekday/weekend shorthand:
        - "every weekday" → [1,2,3,4,5]
        - "every weekend" → [0,6]
      - startDate: ISO timestamp
    
    If user mixes "post now, tomorrow, and Sunday", treat as specific_dates including current time.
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
    
    Return only valid JSON. No markdown. No explanations.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  const tokenUsage = extractTokenUsage(response);

  let parsedResponse;
  try {
    const content = response.content.trim();
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    let jsonStr = jsonMatch ? jsonMatch[0] : content;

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
    parsedResponse = {
      extracted: {},
      stillMissing: missing,
      response:
        "I apologize, but I encountered an error processing your request. Let me try again. To help you schedule posts, could you please tell me:\n\n1. **When would you like to post?** (now, specific dates, or recurring schedule)\n2. **What's your main content goal?** (generate leads, build brand awareness, drive traffic, etc.)\n3. **Who is your target audience?**",
    };
  }

  parsedResponse.extracted = parsedResponse.extracted || {};
  parsedResponse.stillMissing = parsedResponse.stillMissing || [];
  parsedResponse.response =
    parsedResponse.response || "How can I help you with posting?";

  const processedExtracted = processExtractedInfo(parsedResponse.extracted);

  const updatedRequiredInfo = {
    ...requiredInfo,
    ...processedExtracted,
  };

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
    businessProfile,
    brandContext,
    tokenUsage,
  };
}

/**
 * Helper: Process extracted info to normalize dates and times
 */
function processExtractedInfo(extracted) {
  const processed = { ...extracted };

  if (extracted.startDate) {
    processed.startDate = parseToTimestamp(extracted.startDate);
  }

  if (extracted.endDate) {
    processed.endDate = parseToTimestamp(extracted.endDate);
  }

  if (extracted.specificDates && Array.isArray(extracted.specificDates)) {
    processed.specificDates = extracted.specificDates.map((date) =>
      parseToTimestamp(date)
    );
  }

  if (extracted.recurringPattern) {
    processed.recurringPattern = { ...extracted.recurringPattern };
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

  if (lower === "today" || lower === "now") {
    return now.toISOString();
  }

  if (lower === "tomorrow") {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString();
  }

  if (lower.startsWith("next ")) {
    const dayName = lower.replace("next ", "");
    const dayMap = {
      monday: 1, mon: 1,
      tuesday: 2, tue: 2, tues: 2,
      wednesday: 3, wed: 3,
      thursday: 4, thu: 4, thur: 4, thurs: 4,
      friday: 5, fri: 5,
      saturday: 6, sat: 6,
      sunday: 0, sun: 0,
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

  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  return now.toISOString();
}

