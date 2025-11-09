import { ChatOpenAI } from "@langchain/openai";
import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { message } = await request.json();

    if (!message || !message.trim()) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 }
      );
    }

    // Initialize OpenAI model
    const model = new ChatOpenAI({
      modelName: "gpt-4o-mini",
      temperature: 0.3, // Lower temperature for more consistent, focused titles
      openAIApiKey: process.env.OPENAI_API_KEY,
    });

    // Generate title using AI
    const response = await model.invoke([
      {
        role: "system",
        content: `You are a title generator for marketing campaigns. Generate a concise, descriptive title (maximum 4 words) based on the user's campaign description. If the title would be longer than 4 words, use exactly 4 words and ensure it captures the essence. Return ONLY the title, nothing else.`,
      },
      {
        role: "user",
        content: `Generate a 4-word title for this campaign: "${message}"`,
      },
    ]);

    let title = response.content.trim();

    // Remove quotes if AI wrapped the title
    title = title.replace(/^["']|["']$/g, "");

    // Ensure it's max 4 words, add "..." if needed
    const words = title.split(/\s+/);
    if (words.length > 4) {
      title = words.slice(0, 4).join(" ") + "...";
    }

    return NextResponse.json({ title });
  } catch (error) {
    console.error("Error generating campaign title:", error);
    return NextResponse.json(
      { error: "Failed to generate title" },
      { status: 500 }
    );
  }
}
