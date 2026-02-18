/**
 * execute_direct_image_edit tool — simple edits (no approval).
 * Vision analysis + prompt improvement; image pipeline unwired.
 */

import { tool } from "ai";
import { z } from "zod";
import { describeImageForEdits } from "@/lib/ads/constraint/describeImageForEdits";
import { improveDirectEditPrompt } from "@/lib/ads/constraint/improveDirectEditPrompt";

function createExecuteDirectImageEditTool(requestImageUrls) {
  return tool({
    description:
      "Execute a simple image edit immediately. Use when the user attached image(s) and asks for a localized change: remove background, erase object, change text color, tweak style. Executes right away and returns the result in chat. Do NOT use for creating new ads or adding elements (headline, CTA, layout) — use propose_image_request for those.",
    inputSchema: z.object({
      user_request: z.string().describe("The edit instruction (e.g. 'remove background', 'change the headline to red')"),
      image_urls: z.array(z.string()).optional().describe("URLs of attached images. Omit to use request-level attached images."),
    }),
    execute: async ({ user_request, image_urls }) => {
      const urls = (image_urls?.length ? image_urls : requestImageUrls) || [];
      if (urls.length === 0) {
        return JSON.stringify({ error: "No image provided. Please attach an image to edit." });
      }

      try {
        let imageDescription = "";
        try {
          imageDescription = await describeImageForEdits(urls) || "";
        } catch (visionErr) {
          console.warn("[execute_direct_image_edit] Vision failed:", visionErr.message);
        }

        const improvedPrompt = await improveDirectEditPrompt({
          user_request,
          imageDescription: imageDescription || undefined,
        });

        if (process.env.NODE_ENV === "development") {
          console.log("[execute_direct_image_edit] Improved prompt:", improvedPrompt);
        }

        const display_markdown = `*Improved prompt for your edit:*\n\n> ${improvedPrompt.replace(/\n/g, "\n> ")}`;
        return JSON.stringify({ display_markdown, improved_prompt: improvedPrompt });
      } catch (err) {
        console.error("[execute_direct_image_edit] Error:", err);
        return JSON.stringify({ error: err.message || "Prompt improvement failed." });
      }
    },
  });
}

export { createExecuteDirectImageEditTool };
