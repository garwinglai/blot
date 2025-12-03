/**
 * Planner Agent for Social Posting
 * 
 * Generates content based on collected info and asks for approval.
 * Works across all platforms with platform-specific constraints.
 */

import { createJsonModel } from "../../../core/models.js";
import { extractTokenUsage } from "../../../core/token-tracker.js";
import { AIMessage, SystemMessage } from "@langchain/core/messages";

/**
 * Planner Agent
 * Generates post content based on collected requirements
 */
export async function plannerAgent(state) {
  console.log(
    `📅 Planner Reached: Generating post content (${
      state.messages?.length || 0
    } messages in history)`
  );

  const model = createJsonModel();
  const messages = state.messages || [];
  const requiredInfo = state.requiredInfo;
  const businessProfile = state.businessProfile;
  const brandContext = state.brandContext;
  const platform = requiredInfo.platform || 'x';

  // Platform-specific constraints
  const platformConstraints = {
    x: { maxLength: 280, name: "X (Twitter)" },
    linkedin: { maxLength: 3000, name: "LinkedIn" },
    meta: { maxLength: 63206, name: "Meta/Facebook" },
    instagram: { maxLength: 2200, name: "Instagram" },
  };
  
  const platformInfo = platformConstraints[platform] || platformConstraints.x;

  // Calculate how many posts to generate
  let postCount;
  if (requiredInfo.scheduleType === "immediate") {
    postCount = requiredInfo.immediateCount;
  } else if (requiredInfo.scheduleType === "specific_dates") {
    postCount = requiredInfo.specificDates.length;
  } else if (requiredInfo.scheduleType === "recurring") {
    const weeklyVolume = requiredInfo.recurringPattern.volume;
    postCount = Math.ceil(weeklyVolume * 4);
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
    `You are a strategic content creator for ${platformInfo.name} posts. Generate ${postCount} engaging sample ${
      postCount === 1 ? "post" : "posts"
    }.

${businessContextStr}
${brandContextStr}

User's requirements:
- Content Goal: ${requiredInfo.contentGoal}
- Target Audience: ${requiredInfo.targetAudience}
- Content Themes: ${requiredInfo.contentThemes}

IMPORTANT: Use the business context and brand guidelines above to create posts that:
- Reflect the business's unique value proposition
- Are relevant to the business and its location
- Speak directly to the target demographics
- Incorporate the brand's identity naturally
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
- Be under ${platformInfo.maxLength} characters
- Match the content theme
- Include appropriate CTAs for the goal
- Be engaging for the target audience
- Be unique and varied (don't repeat the same structure)

CRITICAL: Respond with valid JSON only.

Format:
{
  "posts": [
    {
      "content": "Your engaging post here with appropriate CTA"
    }
  ],
  "response": "Here's your post preview:\\n\\n**Post Content:**\\n\\n[Post content here]\\n\\n**Goal:** [goal]\\n**Audience:** [audience]\\n\\nUse the buttons below to approve or make changes."
}`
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
    console.log("✅ Successfully parsed planner response");
  } catch (e) {
    console.error("❌ Failed to parse planner response:", e);
    parsedResponse = {
      posts: [],
      response:
        "I've created a posting plan for you.\n\nUse the buttons below to approve or make changes.",
    };
  }

  const planData = {
    posts: parsedResponse.posts || [],
  };

  console.log("✅ Content generated:", planData);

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
    tokenUsage,
  };
}

