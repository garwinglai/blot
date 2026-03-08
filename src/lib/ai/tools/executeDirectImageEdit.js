/**
 * execute_direct_image_edit tool — simple edits (no approval).
 * Vision analysis → prompt improvement → V3 pipeline execution → result inline.
 */

import { tool } from "ai";
import { z } from "zod";
import { describeImageForEdits } from "@/lib/ads/constraint/describeImageForEdits";
import { improveDirectEditPrompt } from "@/lib/ads/constraint/improveDirectEditPrompt";
import { runImagePipeline } from "@/lib/ads/pipeline/v3";

function createExecuteDirectImageEditTool({ requestImageUrls = [], brandKit = null, emitSSE = null, lastEditedImageUrl = null } = {}) {
  return tool({
    description:
      "Execute a simple image edit immediately. Use when the user attached image(s) and asks for a localized change: remove background, erase object, change text color, tweak style. Executes right away and returns the result in chat. Do NOT use for creating new ads or adding elements (headline, CTA, layout) — use propose_image_request for those.",
    inputSchema: z.object({
      user_request: z.string().describe("The edit instruction (e.g. 'remove background', 'change the headline to red')"),
      image_urls: z.array(z.string()).optional().describe("URLs of attached images. Omit to use request-level attached images."),
    }),
    execute: async ({ user_request, image_urls }) => {
      const urls = (image_urls?.length ? image_urls : requestImageUrls) || [];
      // Fall back to last edited image for chaining
      const effectiveUrls = urls.length > 0 ? urls : (lastEditedImageUrl ? [lastEditedImageUrl] : []);

      if (effectiveUrls.length === 0) {
        return JSON.stringify({ error: "No image provided. Please attach an image to edit." });
      }

      try {
        // Vision analysis for context
        let imageDescription = "";
        try {
          imageDescription = await describeImageForEdits(effectiveUrls) || "";
        } catch (visionErr) {
          console.warn("[execute_direct_image_edit] Vision failed:", visionErr.message);
        }

        // Improve the edit prompt with preservation instructions
        const improvedPrompt = await improveDirectEditPrompt({
          user_request,
          imageDescription: imageDescription || undefined,
        });

        if (process.env.NODE_ENV === "development") {
          console.log("[execute_direct_image_edit] Improved prompt:", improvedPrompt);
        }

        // Run through V3 pipeline — classifier picks model, executor runs it
        const streamCallback = emitSSE || (() => {});
        const result = await runImagePipeline({
          userQuery: improvedPrompt,
          imageUrls: effectiveUrls,
          brandKit,
          aspectRatio: "square",
          streamCallback,
        });

        if (result.finalImageUrl) {
          return JSON.stringify({
            resultImageUrl: result.finalImageUrl,
            originalImageUrl: effectiveUrls[0],
            editType: result.plan?.steps?.[0]?.capability || "edit",
            display_markdown: result.displayMarkdown,
          });
        }

        // Pipeline ran but no image produced
        return JSON.stringify({
          error: result.displayMarkdown || "Image editing failed.",
        });
      } catch (err) {
        console.error("[execute_direct_image_edit] Error:", err);
        return JSON.stringify({ error: err.message || "Image editing failed." });
      }
    },
  });
}

export { createExecuteDirectImageEditTool };
