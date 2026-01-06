import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createFastModel } from "@/lib/ai/models";
import { AD_PROMPT_ENHANCER, buildAdPromptEnhancement } from "@/lib/ai/prompts";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

/**
 * POST /api/ads/enhance-prompt
 * Enhance a user's ad prompt with Claude for better image generation
 */
export async function POST(request) {
  const { user, error } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { prompt, brandContext } = await request.json();

    if (!prompt || prompt.trim().length < 3) {
      return NextResponse.json(
        { error: "Prompt must be at least 3 characters" },
        { status: 400 }
      );
    }

    // Use fast model (Haiku) for prompt enhancement
    const model = createFastModel();

    const messages = [
      new SystemMessage(AD_PROMPT_ENHANCER),
      new HumanMessage(buildAdPromptEnhancement(prompt, brandContext)),
    ];

    const response = await model.invoke(messages);
    const enhancedPrompt = response.content.trim();

    return NextResponse.json({ enhancedPrompt });
  } catch (err) {
    console.error("Error enhancing prompt:", err);
    return NextResponse.json(
      { error: err.message || "Failed to enhance prompt" },
      { status: 500 }
    );
  }
}
