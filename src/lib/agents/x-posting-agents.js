/**
 * Agent implementations for X Posting workflow
 */

import { ChatOpenAI } from "@langchain/openai";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";

// Initialize AI model
function createModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o-mini",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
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
- general_chat: questions about features, help, general conversation

Respond with ONLY the intent name, nothing else.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);
  const intent = response.content.trim().toLowerCase();

  console.log(`✅ Intent classified: ${intent}`);

  return {
    intent,
    currentStep: "intent_classified",
  };
}

/**
 * 2. INFO GATHERER
 * Conversationally gathers required information for X posting
 */
export async function infoGathererAgent(state) {
  console.log("📝 Info Gatherer: Collecting required information...");

  const model = createModel();
  const messages = state.messages || [];
  const requiredInfo = state.requiredInfo || {};

  // Check what's missing
  const missing = [];
  if (!requiredInfo.frequency) missing.push("frequency");
  if (!requiredInfo.volume) missing.push("volume");
  if (!requiredInfo.schedule) missing.push("schedule");
  if (!requiredInfo.contentGoal) missing.push("contentGoal");
  if (!requiredInfo.targetAudience) missing.push("targetAudience");
  if (!requiredInfo.startDate) missing.push("startDate");

  // Extract info from latest message using AI
  const systemPrompt = new SystemMessage(
    `You are gathering information for scheduling X posts. Extract structured data from the user's message.

Current state:
- Frequency: ${requiredInfo.frequency || "unknown"}
- Volume: ${requiredInfo.volume || "unknown"}
- Schedule: ${JSON.stringify(requiredInfo.schedule || {})}
- Content Goal: ${requiredInfo.contentGoal || "unknown"}
- Target Audience: ${requiredInfo.targetAudience || "unknown"}
- Start Date: ${requiredInfo.startDate || "unknown"}

Missing information: ${missing.join(", ")}

From the user's latest message, extract ANY of the following:
1. Frequency: daily, weekly, 3x_week, 2x_week, etc (how often to post)
2. Volume: number of posts per period (e.g., 3 posts per week)
3. Schedule: specific times and days (e.g., "9am on weekdays", "Monday and Friday at 2pm")
4. Content Goal: what they want to achieve with posts (e.g., "generate leads", "build brand awareness", "drive website traffic", "engage audience", "get sign-ups", "product launch", "thought leadership")
5. Target Audience: who they're trying to reach (e.g., "potential customers", "cold leads", "warm leads", "current users", "industry professionals")
6. Start date: when to start posting (e.g., "today", "tomorrow", "next Monday", a specific date)

IMPORTANT: Respond with valid JSON only. No markdown, no extra text. Format:
{
  "extracted": {
    "frequency": "weekly",
    "volume": 3,
    "schedule": {"time": "9:00 AM", "days": ["monday", "wednesday", "friday"]},
    "contentGoal": "generate leads for my SaaS product",
    "targetAudience": "potential customers",
    "startDate": "2025-11-07"
  },
  "stillMissing": ["..."],
  "response": "Perfect! I&apos;ll create posts to generate leads. What days and times work best?"
}

If everything is complete, set "stillMissing": []
If information wasn&apos;t provided for a field, omit it from "extracted".

When asking for missing info, use natural language:
- Instead of "themes", ask: "What&apos;s your goal with these posts?" or "What do you want to achieve?"
- For audience, ask: "Who are you trying to reach?"

Keep your response friendly, conversational, and concise.`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  let parsedResponse;
  try {
    // Try to extract JSON from the response
    const content = response.content.trim();
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    const jsonStr = jsonMatch ? jsonMatch[0] : content;
    parsedResponse = JSON.parse(jsonStr);
  } catch (e) {
    console.error("Failed to parse info gatherer response:", e);
    console.error("Raw response:", response.content);
    parsedResponse = {
      extracted: {},
      stillMissing: missing,
      response: "I&apos;d be happy to help schedule X posts! Could you tell me:\n• How often? (daily, weekly, etc.)\n• What days/times?\n• How many posts?\n• What topics should I cover?",
    };
  }

  // Process and normalize extracted data
  const processedExtracted = processExtractedInfo(parsedResponse.extracted);

  // Update required info with extracted data
  const updatedRequiredInfo = {
    ...requiredInfo,
    platform: "x",
    ...processedExtracted,
  };

  const gatheringComplete = parsedResponse.stillMissing.length === 0;

  console.log(`✅ Info gathering ${gatheringComplete ? "complete" : "in progress"}`);
  console.log("Updated info:", updatedRequiredInfo);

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

  const model = createModel();
  const requiredInfo = state.requiredInfo;

  const systemPrompt = new SystemMessage(
    `You are a strategic content planner for X (Twitter) posts. Create a goal-driven posting schedule.

User requirements:
- Frequency: ${requiredInfo.frequency}
- Volume: ${requiredInfo.volume} posts per period
- Schedule: ${JSON.stringify(requiredInfo.schedule)}
- Content Goal: ${requiredInfo.contentGoal}
- Target Audience: ${requiredInfo.targetAudience}
- Start: ${requiredInfo.startDate}

Generate:
1. A clear, formatted posting schedule
2. Sample posts optimized for their goal (keep under 280 characters each)
3. Appropriate CTAs based on their goal
4. Ask for user approval

Content Strategy by Goal:
- "generate leads" / "get sign-ups": Include value prop, CTAs like "DM me", "Link in bio", problem-solution framing
- "build brand awareness": Thought leadership, insights, questions to spark engagement, no hard sells
- "drive traffic": Teaser content with "Read more" hooks, link indicators
- "engage audience": Questions, polls, relatable content, community-building
- "product launch": Excitement, features, benefits, early access, countdown vibes

Format your response like this:

**Your X Posting Schedule**

🎯 **Goal:** ${requiredInfo.contentGoal}
👥 **Audience:** ${requiredInfo.targetAudience}
📅 **Schedule:** ${requiredInfo.volume} posts ${requiredInfo.frequency}
⏰ **Times:** ${requiredInfo.schedule?.time || 'TBD'} on ${requiredInfo.schedule?.days?.join(', ') || 'specified days'}
🚀 **Starts:** ${requiredInfo.startDate}

**Sample Posts (First Week):**

1. [Date/Day] - [Goal-optimized tweet with appropriate CTA]

2. [Date/Day] - [Goal-optimized tweet with appropriate CTA]

3. [Date/Day] - [Goal-optimized tweet with appropriate CTA]

I&apos;ll continue generating fresh, goal-aligned content for each scheduled post.

Does this look good? Reply **"yes"** to activate, **"modify"** to make changes, or **"cancel"** to stop.`
  );

  const response = await model.invoke([systemPrompt]);

  // Also generate structured plan for execution
  const planData = {
    frequency: requiredInfo.frequency,
    volume: requiredInfo.volume,
    schedule: requiredInfo.schedule,
    contentGoal: requiredInfo.contentGoal,
    targetAudience: requiredInfo.targetAudience,
    startDate: requiredInfo.startDate,
    duration: requiredInfo.duration || 'ongoing',
    posts: [], // Will be populated by executor
  };

  console.log("✅ Plan generated");

  return {
    messages: [new AIMessage(response.content)],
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

  if (latestMessage.includes("yes") || latestMessage.includes("approve") || latestMessage.includes("looks good") || latestMessage.includes("perfect")) {
    approved = true;
    responseMessage = "Great! Setting up your X posting schedule now...";
  } else if (latestMessage.includes("modify") || latestMessage.includes("change") || latestMessage.includes("different") || latestMessage.includes("adjust")) {
    approved = "modify";
    responseMessage = "No problem! What would you like to change?";
  } else if (latestMessage.includes("cancel") || latestMessage.includes("stop") || latestMessage.includes("no") || latestMessage.includes("nevermind")) {
    approved = false;
    responseMessage = "Okay, I&apos;ve cancelled the posting schedule. Let me know if you need anything else!";
  } else {
    // Unclear response - ask for clarification
    responseMessage = "I&apos;m not sure about that. Could you reply with **yes** to activate, **modify** to make changes, or **cancel** to stop?";
  }

  console.log(`✅ Approval decision: ${approved}`);

  return {
    messages: [new AIMessage(responseMessage)],
    approved,
    awaitingApproval: approved === null, // Keep waiting if unclear
    currentStep: approved === true ? "approved" : approved === "modify" ? "modifying" : approved === false ? "cancelled" : "awaiting_clarification",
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

Guidelines:
1. Provide strategic, actionable advice based on the user's business context
2. Ask clarifying questions when needed to give better advice
3. Use frameworks and proven marketing principles
4. Be specific and tactical - give concrete next steps
5. Consider their budget, resources, and business stage
6. If they haven't provided business info, ask about it to personalize advice
7. Keep responses concise but thorough
8. Use bullet points for clarity when listing strategies

Tone: Professional yet approachable, like a senior marketing consultant who genuinely wants to help.`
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
 */
function processExtractedInfo(extracted) {
  const processed = { ...extracted };
  
  // Process startDate - convert to ISO timestamp
  if (extracted.startDate) {
    processed.startDate = parseToTimestamp(extracted.startDate);
  }
  
  // Process schedule - convert to timestamps if future scheduling
  if (extracted.schedule) {
    const schedule = extracted.schedule;
    
    // Check if this is "immediate" posting (today, now, right now, immediately)
    const immediateKeywords = ['now', 'immediately', 'right now', 'asap'];
    const scheduleStr = JSON.stringify(schedule).toLowerCase();
    const isImmediate = immediateKeywords.some(keyword => scheduleStr.includes(keyword));
    
    if (isImmediate) {
      // For immediate posts, set schedule to null and startDate to now
      processed.schedule = null;
      processed.startDate = new Date().toISOString();
    } else {
      // For future scheduling, convert to proper timestamps
      processed.schedule = normalizeSchedule(schedule);
    }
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
  if (lower === 'today' || lower === 'now') {
    return now.toISOString();
  }
  
  // Handle "tomorrow"
  if (lower === 'tomorrow') {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString();
  }
  
  // Handle "next Monday", "next week", etc.
  if (lower.startsWith('next ')) {
    const dayName = lower.replace('next ', '');
    const dayMap = {
      'monday': 1, 'mon': 1,
      'tuesday': 2, 'tue': 2, 'tues': 2,
      'wednesday': 3, 'wed': 3,
      'thursday': 4, 'thu': 4, 'thur': 4, 'thurs': 4,
      'friday': 5, 'fri': 5,
      'saturday': 6, 'sat': 6,
      'sunday': 0, 'sun': 0,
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
    
    if (dayName === 'week') {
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
 * Helper: Normalize schedule object with timestamps
 */
function normalizeSchedule(schedule) {
  if (!schedule) return null;
  
  const normalized = { ...schedule };
  
  // Ensure days is an array of day names or timestamps
  if (schedule.days && Array.isArray(schedule.days)) {
    // Convert day names like "today", "tomorrow" to timestamps
    normalized.days = schedule.days.map(day => {
      if (typeof day === 'string') {
        // If it's a date-like string, convert to timestamp
        const timestamp = parseToTimestamp(day);
        return timestamp;
      }
      return day;
    });
  }
  
  // Keep time as is (e.g., "9:00 AM")
  if (!schedule.time) {
    normalized.time = "9:00 AM"; // Default time
  }
  
  return normalized;
}

/**
 * Helper: Generate actual post schedule from plan with goal-aligned content
 */
function generatePostSchedule(plan) {
  console.log("Generating goal-driven post schedule from plan:", plan);
  
  const posts = [];
  const goal = plan.contentGoal || "engage audience";
  const audience = plan.targetAudience || "potential customers";
  const volume = plan.volume || 3;
  
  // Generate goal-specific content templates
  const contentTemplates = getGoalAlignedContent(goal, audience);
  
  // Handle immediate posting (no schedule)
  if (!plan.schedule || plan.schedule === null) {
    console.log("Generating immediate posts");
    const now = new Date();
    
    for (let i = 0; i < volume; i++) {
      // Space out immediate posts by 1 minute each
      const postDate = new Date(now.getTime() + (i * 60000));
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
  
  // Handle future scheduling
  const schedule = plan.schedule;
  const startDate = new Date(plan.startDate);
  
  // Parse the time
  const [timeStr, period] = schedule.time?.split(' ') || ["9:00", "AM"];
  let [hours, minutes] = timeStr.split(':').map(Number);
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  
  // schedule.days now contains ISO timestamps
  if (schedule.days && Array.isArray(schedule.days) && schedule.days.length > 0) {
    // Days are already timestamps, use them directly
    const scheduleDates = schedule.days.map(day => new Date(day));
    
    // Generate posts for each scheduled date
    for (let i = 0; i < Math.min(scheduleDates.length, volume * 4); i++) {
      const postDate = new Date(scheduleDates[i % scheduleDates.length]);
      postDate.setHours(hours, minutes || 0, 0, 0);
      
      // If we need more posts than dates provided, repeat the pattern over weeks
      if (i >= scheduleDates.length) {
        const weeksToAdd = Math.floor(i / scheduleDates.length);
        postDate.setDate(postDate.getDate() + (weeksToAdd * 7));
      }
      
      posts.push({
        content: contentTemplates[i % contentTemplates.length],
        scheduledFor: postDate.toISOString(),
        goal,
        audience,
      });
      
      if (posts.length >= volume * 4) break;
    }
  } else {
    // Fallback: use frequency pattern if no specific days
    console.log("No specific days provided, using frequency pattern");
    const frequencyDays = plan.frequency === 'daily' ? 1 : 7 / volume;
    
    for (let i = 0; i < volume * 4; i++) {
      const postDate = new Date(startDate);
      postDate.setDate(startDate.getDate() + Math.floor(i * frequencyDays));
      postDate.setHours(hours, minutes || 0, 0, 0);
      
      posts.push({
        content: contentTemplates[i % contentTemplates.length],
        scheduledFor: postDate.toISOString(),
        goal,
        audience,
      });
    }
  }
  
  console.log(`Generated ${posts.length} goal-aligned scheduled posts`);
  return posts;
}

/**
 * Helper: Get content templates based on goal
 */
function getGoalAlignedContent(goal, audience) {
  const goalLower = goal.toLowerCase();
  
  // Lead Generation / Sign-ups
  if (goalLower.includes('lead') || goalLower.includes('sign-up') || goalLower.includes('signup') || goalLower.includes('conversion')) {
    return [
      `Struggling with [pain point]? We&apos;ve helped 100+ companies solve this. DM me for a free strategy session. 🚀`,
      `Here&apos;s the exact framework we use to [achieve result]. Want the full playbook? Link in bio. 📈`,
      `Most businesses waste $X on [problem]. Here&apos;s how we help you avoid that. Let&apos;s chat → DM me. 💡`,
      `Just helped a client achieve [impressive result]. Want similar results? Drop a comment and I&apos;ll reach out. ⬇️`,
      `Free resource alert: [Value prop] Download link in bio. Limited time only! 🎁`,
    ];
  }
  
  // Brand Awareness / Thought Leadership
  if (goalLower.includes('awareness') || goalLower.includes('thought leadership') || goalLower.includes('brand')) {
    return [
      `Hot take: [Controversial but reasonable opinion]. What&apos;s your take? 🤔`,
      `The future of [industry] isn&apos;t what you think. Here&apos;s what I&apos;m seeing... 🔮`,
      `After 5 years in [field], here&apos;s the one thing nobody talks about: [insight]. Thread 🧵`,
      `Everyone says [common advice]. But here&apos;s what actually works in 2025: [contrarian insight]. 💡`,
      `Quick story: [Relatable experience that demonstrates expertise]. Anyone else experienced this? 📖`,
    ];
  }
  
  // Drive Traffic / Website Visits
  if (goalLower.includes('traffic') || goalLower.includes('website') || goalLower.includes('blog') || goalLower.includes('content')) {
    return [
      `Just published: The complete guide to [topic]. This took 40 hours to research. Worth every minute. 👇 [link placeholder]`,
      `5 mistakes everyone makes with [topic]. #3 will surprise you. Full breakdown on the blog → [link placeholder] 📝`,
      `Case study: How we [achieved result]. Full walkthrough with screenshots: [link placeholder] 📊`,
      `New post alert 🚨 Everything I learned about [topic] in one place: [link placeholder]`,
      `This changed my entire approach to [topic]. Read the full story: [link placeholder] 💡`,
    ];
  }
  
  // Engagement / Community Building
  if (goalLower.includes('engage') || goalLower.includes('community') || goalLower.includes('audience')) {
    return [
      `Quick poll: What&apos;s your biggest challenge with [relevant topic]? Drop a 🔥 if you&apos;ve dealt with this.`,
      `Unpopular opinion: [Interesting take]. Agree or disagree? Let&apos;s debate in the comments. 💬`,
      `Tell me you work in [industry] without telling me you work in [industry]. I&apos;ll go first... 😂`,
      `What&apos;s the best advice you&apos;ve received about [topic]? Mine: [advice]. What&apos;s yours? ⬇️`,
      `If you could change one thing about [industry/topic], what would it be? Genuinely curious. 🤔`,
    ];
  }
  
  // Product Launch / Announcement
  if (goalLower.includes('launch') || goalLower.includes('product') || goalLower.includes('announcement')) {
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

