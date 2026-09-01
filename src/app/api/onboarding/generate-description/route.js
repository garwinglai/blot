import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import { generateTextWithFallback } from "@/lib/ai/core";
import { meterForLLM } from "@/lib/billing/credits";
import { hasCompletedOnboarding, spendGate } from "@/lib/billing/creditGate";

/**
 * POST /api/onboarding/generate-description
 * Generates a business description from Shopify product data.
 */
export async function POST(request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Comped during onboarding (see below), but comped is still our money — an
  // account that came back on day nine to finish onboarding has had its week.
  const gate = await spendGate(user, supabase);
  if (gate) return gate;

  const { business_name, industry, products } = await request.json();

  if (!products?.length) {
    return NextResponse.json({ error: "Products required" }, { status: 400 });
  }

  const productList = products.slice(0, 10).map((p) => p.title).join(", ");

  try {
    const { text } = await generateTextWithFallback("fast", {
      system:
        "You are a marketing copywriter. Write a concise 2-sentence business description based on the company's product catalog. Focus on what they sell and who it's for. Return ONLY the description text.",
      prompt: `Business: ${business_name || "Unknown"}\nIndustry: ${industry || "Unknown"}\nProducts: ${productList}`,
      maxTokens: 200,
      // Onboarding-only route, and onboarding is free — a new account must land
      // on its full 3,000-credit grant. Still metered so the COGS is recorded;
      // `comped` is what stops it reaching the user's balance.
      meter: meterForLLM({ userId: user.id, supabase }, "onboarding", {
        comped: !(await hasCompletedOnboarding(user.id, supabase)),
      }),
    });

    return NextResponse.json({ description: text.trim() });
  } catch (err) {
    console.error("Generate description error:", err);
    return NextResponse.json({ error: "Failed to generate description" }, { status: 500 });
  }
}
