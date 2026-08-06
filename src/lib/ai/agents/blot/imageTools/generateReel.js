/**
 * generate_reel tool — turn a single product image (or a generated keyframe)
 * into a short vertical video clip (the building block of an Instagram reel).
 *
 * Image-to-video: the image is the locked starting frame; the motion prompt
 * guides how the shot moves. One ~5s 9:16 clip per call — chat is the iteration
 * loop, same as the image tools.
 *
 * TEST PHASE: synchronous (we await the clip in-turn so quality can be judged).
 * Production will move to the Fal queue + webhook. Gated behind
 * REEL_GENERATION_ENABLED so it's off until the output quality is validated.
 */

import { tool } from "ai";
import { z } from "zod";
import { generateReel as runGenerateReel } from "@/services/fal";
import { emitGeneratedVideo } from "./emitGeneratedVideo";
import { meterFor } from "@/lib/billing/credits";
import { startImageProgress, clearImageProgress } from "./imageProgress";

// Keep the product on-model: prepend a stability clause so the motion model
// animates the scene/camera without warping the product itself.
function buildReelMotion(prompt) {
  return (
    `${prompt.trim()}. Keep the product exactly as shown in the starting frame — ` +
    `same shape, colors, label, and proportions; do not distort or redesign it. ` +
    `Smooth, professional advertising motion.`
  );
}

export function createGenerateReelTool(context) {
  return tool({
    description:
      "Turn a product image into a short vertical video clip (a reel). Use when " +
      "the user wants to animate a product photo or a generated ad image into " +
      "motion — e.g. 'make this into a reel', 'animate this', 'turn my product " +
      "photo into a short video'. Pass the image URL to animate (an attached " +
      "product photo, an @-mentioned product's image, or a previously generated " +
      "ad image) and a short motion direction describing how the shot should " +
      "move (camera movement, what animates). One ~5s clip per call. This is a " +
      "video — do NOT use it for still images (use generate_ad / edit_image). " +
      "This makes a STANDALONE reel (saved to the library). Do NOT use it to build " +
      "a CAMPAIGN ad's video — for that, set the angle's format to video and call " +
      "build_campaign, which generates the clip into the plan.",
    inputSchema: z.object({
      image_url: z.string().url().describe(
        "URL of the starting frame to animate — a product photo, @-mentioned " +
        "product image, or a previously generated ad image.",
      ),
      motion_prompt: z.string().min(1).describe(
        "Short motion direction in the user's terms, describing camera movement " +
        "and what animates (e.g. 'camera slowly pushes in, product rotates gently, " +
        "soft studio light'). Do not invent extra subjects.",
      ),
      duration: z.enum(["5", "10"]).optional().describe(
        "Clip length in seconds. Defaults to 5. Use 10 only if the user asks for a longer clip.",
      ),
    }),
    execute: async ({ image_url, motion_prompt, duration }) => {
      // A clip is the slowest thing chat can ask for, so the live counter
      // matters most here.
      const progress = startImageProgress(context, ["Animating your clip", "Saving your clip"]);
      try {
        const result = await runGenerateReel({
          imageUrl: image_url,
          prompt: buildReelMotion(motion_prompt),
          durationSec: duration ? Number(duration) : undefined,
          // The user picks the reel model in the composer; the LLM never chooses.
          model: context?.videoModel,
          meter: meterFor(context, "video"),
        });
        if (!result.ok) {
          progress.clear();
          // Test phase: surface the real Fal reason (status + validation/refusal
          // text) so a model-specific failure (e.g. Veo content safety) is
          // diagnosable instead of a generic "couldn't generate".
          return JSON.stringify({
            error: result.error,
            suggestion: result.detail ? `${result.detail}` : result.suggestion,
          });
        }

        progress.advance(1);
        const entry = await emitGeneratedVideo({
          ctx: context,
          sourceUrl: result.url,
          prompt: motion_prompt,
        });
        progress.finish();
        return JSON.stringify({ generated_videos: [entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't generate that reel.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
