import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import { generateTextWithFallback } from "@/lib/ai/core";

export async function POST(request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { description, business_name, industry } = await request.json();

  if (!description?.trim()) {
    return NextResponse.json({ error: "Description is required" }, { status: 400 });
  }

  try {
    const { text } = await generateTextWithFallback("fast", {
      system:
        "You are a marketing copywriter. Improve the given business description to be clear, compelling, and professional. Keep it concise (2-3 sentences max). Return ONLY the improved description text, no quotes or explanation.",
      prompt: `Business: ${business_name || "Unknown"}\nIndustry: ${industry || "Unknown"}\n\nOriginal description:\n${description}`,
      maxTokens: 300,
    });

    return NextResponse.json({ improved_description: text.trim() });
  } catch (err) {
    console.error("Improve description error:", err);
    return NextResponse.json({ error: "Failed to improve description" }, { status: 500 });
  }
}
