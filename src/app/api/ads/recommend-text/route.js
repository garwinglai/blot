import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { HumanMessage } from "@langchain/core/messages";
import { createFastModel } from "@/lib/ai/models";

/**
 * POST /api/ads/recommend-text
 * Use Claude to analyze an ad image and recommend text overlays
 */
export async function POST(request) {
  const { user, error } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { imageUrl, originalPrompt, imageWidth, imageHeight } = await request.json();

    if (!imageUrl) {
      return NextResponse.json({ error: "Image URL is required" }, { status: 400 });
    }

    // Fetch the image and convert to base64
    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) {
      throw new Error("Failed to fetch image");
    }
    const imageBuffer = await imageResponse.arrayBuffer();
    const base64Image = Buffer.from(imageBuffer).toString("base64");
    const mimeType = imageResponse.headers.get("content-type") || "image/png";

    // Use Claude to analyze and suggest text
    const model = createFastModel();

    const prompt = `You are a marketing designer helping create ad copy. Analyze this ad image and the user's original prompt to suggest text overlays.

Original prompt: "${originalPrompt || "Create an ad"}"
Image dimensions: ${imageWidth || 1024}x${imageHeight || 768}

Based on the image and prompt, suggest 1-3 text elements that would enhance this ad. For each text element, provide:
1. The text content (short, punchy copy)
2. Suggested position (x, y coordinates as percentages of image size, e.g., 50% = center)
3. Role (headline, subheadline, or cta)
4. Suggested style (fontSize, fontWeight)

Consider:
- Leave space around the main visual elements
- Headlines should be prominent and positioned where they won't obscure key imagery
- CTAs (call to action) typically go at the bottom
- Keep text concise and impactful

Respond ONLY with valid JSON in this exact format:
{
  "textElements": [
    {
      "content": "Your Headline Here",
      "role": "headline",
      "position": { "xPercent": 50, "yPercent": 15 },
      "style": { "fontSize": 48, "fontWeight": "700", "fill": "#ffffff" }
    },
    {
      "content": "Supporting text",
      "role": "subheadline",
      "position": { "xPercent": 50, "yPercent": 25 },
      "style": { "fontSize": 24, "fontWeight": "400", "fill": "#ffffff" }
    },
    {
      "content": "Shop Now",
      "role": "cta",
      "position": { "xPercent": 50, "yPercent": 85 },
      "style": { "fontSize": 20, "fontWeight": "600", "fill": "#ffffff" }
    }
  ]
}

Choose appropriate text colors that contrast well with the image background in that region.`;

    const message = new HumanMessage({
      content: [
        {
          type: "image_url",
          image_url: {
            url: `data:${mimeType};base64,${base64Image}`,
          },
        },
        {
          type: "text",
          text: prompt,
        },
      ],
    });

    const response = await model.invoke([message]);
    const responseText = response.content;

    // Parse the JSON response
    let textRecommendations;
    try {
      // Extract JSON from the response (in case there's extra text)
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        textRecommendations = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error("No JSON found in response");
      }
    } catch (parseError) {
      console.error("Failed to parse Claude response:", responseText);
      // Return default suggestions if parsing fails
      textRecommendations = {
        textElements: [
          {
            content: "Your Headline",
            role: "headline",
            position: { xPercent: 50, yPercent: 15 },
            style: { fontSize: 48, fontWeight: "700", fill: "#ffffff" },
          },
        ],
      };
    }

    // Convert percentages to actual pixel positions
    const width = imageWidth || 1024;
    const height = imageHeight || 768;

    const textLayers = textRecommendations.textElements.map((element, index) => {
      // Clamp percentages to valid range (0-100) to prevent off-canvas text
      const xPercent = Math.max(0, Math.min(100, element.position.xPercent || 50));
      const yPercent = Math.max(0, Math.min(100, element.position.yPercent || 10));

      // Calculate position with margin to keep text visible
      const margin = 50; // pixels from edge
      let x = Math.round((xPercent / 100) * width);
      let y = Math.round((yPercent / 100) * height);

      // Clamp to ensure text stays within visible area
      x = Math.max(margin, Math.min(width - margin, x));
      y = Math.max(margin, Math.min(height - margin, y));

      return {
        content: element.content,
        role: element.role,
        x,
        y,
        style: {
          fontSize: element.style.fontSize || 32,
          fontWeight: element.style.fontWeight || "600",
          fill: element.style.fill || "#ffffff",
          fontFamily: "Inter, sans-serif",
          align: "center",
          lineHeight: 1.2,
        },
        order: index,
      };
    });

    return NextResponse.json({ textLayers });
  } catch (err) {
    console.error("Error recommending text:", err);
    return NextResponse.json(
      { error: err.message || "Failed to recommend text" },
      { status: 500 }
    );
  }
}
