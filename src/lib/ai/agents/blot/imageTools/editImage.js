/**
 * editImage tool — modify an existing image the user dropped into chat.
 *
 * Use for: remove/change an object, swap or recolor the background, relight,
 * or add SHORT in-image text ("50% OFF"). NOT for cutting out the background
 * (use remove_background — cheaper/cleaner) and NOT for building an ad around a
 * product (that's generate_ad, Phase 2).
 *
 * The LLM passes the dropped image's URL (from the attached-image annotation)
 * and writes a faithful, literal instruction. buildEditInstruction wraps it so
 * the model changes ONLY what was asked and leaves the rest of the image intact.
 */

import { tool } from "ai";
import { z } from "zod";
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { buildEditInstruction } from "@/lib/ads/creative/buildEditInstruction";
import { readChatDrafts, pendingChatDrafts } from "@/lib/ads/creative/chatPromptDrafts";
import { SAVE_IMAGE_STEP } from "./imageProgress";

export function createEditImageTool(context) {
  return tool({
    description:
      "Edit an existing image the user attached: remove or change an object, " +
      "swap or recolor the background, relight, or add short text. Pass the " +
      "attached image's URL and a literal instruction of the single change to " +
      "make. Quote any in-image text exactly, e.g. add the text \"50% OFF\". " +
      "Do not use this to cut out a background (use remove_background).",
    inputSchema: z.object({
      image_url: z.string().url().describe("URL of the attached image to edit."),
      instruction: z.string().min(1).describe(
        "The single, literal change to make. Do not invent scenes or props. " +
        "Quote in-image text verbatim.",
      ),
      despite_pending_draft: z.boolean().optional().describe(
        "Only when a picture is awaiting approval AND the user has asked to change a "
        + "DIFFERENT, existing image instead — one they already have. If their words are "
        + "about the shot you just described to them, this is the wrong tool: say yes with "
        + "generate_ad and its draft_id, or revise it with generate_ad and `changes`.",
      ),
    }),
    execute: async ({ image_url, instruction, despite_pending_draft }) => {
      /**
       * ⚠️ AN APPROVED PICTURE THAT WAS NEVER MADE OUTRANKS AN EDIT. Live 2026-08-18: the
       * owner attached a NEW reference, Blot drafted a shot for it and described it, the
       * owner said "generate - keep it exactly the same, just new pose" — and that landed
       * here, on the url of the PREVIOUS generated image. The draft was never rendered. The
       * owner watched their new reference be ignored and the old picture re-cooked, and the
       * words that did it ("keep it exactly the same") are the most natural way there is to
       * approve a shot you have just been told about.
       *
       * generate_ad has carried a re-draft guard for exactly this since 2026-08-13, and this
       * tool sat one door over with no idea drafts existed. An unrendered draft means the
       * owner has read a description and not yet been given the picture; editing something
       * else at that moment is always the wrong read of "yes".
       *
       * The escape is explicit rather than absent, because wanting an old image touched up
       * while a draft is pending is rare but real.
       */
      const pending = context?.conversationId && !despite_pending_draft
        ? pendingChatDrafts(readChatDrafts(context.conversation)).at(-1) || null
        : null;
      if (pending) {
        return JSON.stringify({
          error: "A picture is still awaiting approval and has not been made yet.",
          draft_id: pending.id,
          suggestion:
            "Read what the user MEANT. If their last message was a yes to the shot you "
            + `described — any wording, including "keep it the same, just X" — call `
            + `generate_ad with draft_id "${pending.id}" and nothing else. If they asked for `
            + "a change to that shot, call generate_ad with `changes` in their words. Only "
            + "if they genuinely asked you to alter a DIFFERENT picture they already have, "
            + "call edit_image again with despite_pending_draft: true.",
        });
      }
      /**
       * ⚠️ DELIBERATELY NOT GATED, unlike generate_ad, replicate_ad and compose.
       * Those three MAKE an ad and were found ungated on 2026-08-16; this one
       * changes an image the owner already has.
       *
       * The gate reroll only helps when the defect came from this render. Here it
       * usually did not: garbled lettering in the corner of the source survives the
       * edit, trips the check, and buys a second image that cannot fix a defect it
       * did not create. The owner also asked for one specific change, and silently
       * rolling again returns a different edit than the one they looked at.
       *
       * Revisit if edits start introducing defects of their own — the measurement
       * to make is what share of edit-time defects are absent from the source.
       */
      const result = await renderCreative({
        intent: "edit",
        approvedPrompt: buildEditInstruction(instruction),
        imageUrls: [image_url],
        model: context?.imageModel,
        ctx: context,
        progressLabels: ["Making your edit", SAVE_IMAGE_STEP],
        errorCopy: { error: "Couldn't edit that image." },
        destination: {
          kind: "chat",
          derivationType: "edited",
          prompt: instruction,
          sourceImageUrl: image_url, // inherit the edited creative's ad box
        },
      });
      if (!result.ok) {
        return JSON.stringify({ error: result.error, suggestion: result.suggestion });
      }
      return JSON.stringify({ generated_images: [result.entry] });
    },
  });
}
