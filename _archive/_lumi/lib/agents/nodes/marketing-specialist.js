/**
 * Marketing Specialist Node
 * 
 * Provides expert marketing advice personalized to user's business.
 */

import { createModel } from "../core/models.js";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";

/**
 * Marketing Specialist Agent
 * Provides marketing strategy and advice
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

