/**
 * propose_image_request tool — HITL flow for ad creative approval.
 * Fills ImageRequest via constraint pipeline; emits SSE progress.
 */

import { tool } from "ai";
import { z } from "zod";
import {
  fillImageRequest,
  patchImageRequest,
  resolveLayoutId,
  getValidLayoutIds,
  ASPECT_TO_DIMENSIONS,
  normalizeEdits,
} from "@/lib/ads/constraint/fillImageRequest";
import { brandToImageRequestBrand } from "@/lib/ads/imageRequestSchema";
import { describeImageForEdits } from "@/lib/ads/constraint/describeImageForEdits";

const DIMENSIONS_TO_ASPECT = { "1:1": "square", "4:5": "portrait_4x5", "9:16": "story", "16:9": "landscape" };

/** Parse user message for layout (~id) or aspect (#ratio) tokens. */
function parseLayoutAndAspectFromMessage(message) {
  if (!message || typeof message !== "string") return {};
  const out = {};
  const validLayoutIds = getValidLayoutIds();
  const layoutMatch = message.match(/~(auto_layout|[a-zA-Z0-9_]+)/);
  if (layoutMatch) {
    const id = layoutMatch[1];
    if (id === "auto_layout" || validLayoutIds.includes(id)) out.layoutId = id;
  }
  const aspectMatch = message.match(/#(1:1|4:5|9:16|16:9)/);
  if (aspectMatch) out.dimensions = aspectMatch[1];
  return out;
}

function createProposeImageRequestTool(context) {
  const { userAspectRatio, userLayoutId, brandKit, supabase, userId, emitSSE, conversationId, requestImageUrls, userMessage } = context;

  return tool({
    description:
      "Propose an image request for user approval. Use for: creating NEW ads, adding elements (headline, CTA, layout), placing product in a scene, or revising a rejected draft. " +
      "Set is_edit=true when revising the current proposal or draft (change layout, copy, wireframe). Set is_edit=false when the user wants a NEW ad or different approach. " +
      "When the user explicitly requests a specific layout, dimensions, copy field, or objective, pass the value in layout_id, dimensions, copy_updates, or objective to apply instantly. " +
      "The user will see an approval card. Include a short reason. Do NOT use for simple in-place edits (remove background, erase object, change text color) — use execute_direct_image_edit for those.",
    inputSchema: z.object({
      user_request: z.string().describe("User's request (e.g. 'create a lifestyle ad', 'change the layout to bottom text top image')"),
      is_edit: z.boolean().optional().describe("True when revising the current proposal or rejected draft. False when creating a new/different ad."),
      image_urls: z.array(z.string()).optional().describe("URLs of attached/referenced images for edits"),
      reason: z.string().describe("Short reason for the approval card"),
      layout_id: z.string().optional().describe("When user explicitly requests a layout, pass template id or 'auto_layout' to apply instantly"),
      dimensions: z.enum(["1:1", "4:5", "9:16", "16:9"]).optional().describe("When user explicitly requests aspect ratio (e.g. 'make it 4:5'), pass to apply instantly"),
      copy_updates: z
        .object({
          headline: z.string().optional(),
          subhead: z.string().optional(),
          cta: z.string().optional(),
          badge: z.string().optional(),
          disclaimer: z.string().optional(),
        })
        .optional()
        .describe("When user explicitly requests copy changes (e.g. 'change headline to X'), pass to merge into copy instantly"),
      objective: z.enum(["awareness", "traffic", "leads", "conversions", "buyers"]).optional().describe("When user explicitly requests an objective, pass to apply instantly"),
      add_edits: z
        .array(
          z.object({
            type: z.enum(["remove_background", "erase_object", "in_context_edit"]),
            target: z.string().optional(),
          })
        )
        .optional()
        .describe("When user explicitly requests edits (e.g. remove background), pass to append to edits"),
    }),
    execute: async ({
      user_request,
      is_edit = false,
      image_urls,
      reason,
      layout_id: argLayoutId,
      dimensions: argDimensions,
      copy_updates,
      objective: argObjective,
      add_edits,
    }) => {
      const urls = (image_urls?.length ? image_urls : requestImageUrls) || [];
      const willLoadDraft = is_edit && supabase && userId && conversationId;
      const willAnalyzeImages = urls.length > 0;

      const pipelineSteps = [
        ...(willLoadDraft ? [{ label: "Loading draft", status: "pending" }] : []),
        ...(willAnalyzeImages ? [{ label: "Analyzing your images", status: "pending" }] : []),
        { label: "Building your prompt structure", status: "pending" },
        { label: "Preparing review", status: "pending" },
      ];
      if (emitSSE) {
        emitSSE({ type: "pipeline_plan", steps: pipelineSteps });
        emitSSE({ type: "thinking", step: is_edit ? "Applying your changes..." : "Designing your ad..." });
      }

      let stepIndex = 0;
      const emitStep = (status) => {
        if (emitSSE) {
          emitSSE({ type: "pipeline_step", stepIndex, totalSteps: pipelineSteps.length, label: pipelineSteps[stepIndex].label, status });
        }
      };
      const advanceStep = () => {
        if (emitSSE) emitStep("done");
        stepIndex += 1;
        if (stepIndex < pipelineSteps.length && emitSSE) emitStep("active");
      };
      if (emitSSE) emitStep("active");

      let baseImageRequest = null;
      if (willLoadDraft) {
        const { data: conv } = await supabase
          .from("conversations")
          .select("metadata")
          .eq("id", conversationId)
          .eq("user_id", userId)
          .single();
        const meta = conv?.metadata || {};
        baseImageRequest = meta.pending_image_request?.image_request ?? meta.last_proposed_image_request ?? null;
        advanceStep();
      }

      let imageDescription = null;
      if (willAnalyzeImages) {
        if (emitSSE) emitSSE({ type: "thinking", step: "Analyzing your images..." });
        imageDescription = await describeImageForEdits(urls);
        advanceStep();
      }

      // Fast path: when revising and we have overrides from tool args or context, patch directly (skip LLM)
      let image_request;
      if (willLoadDraft && baseImageRequest) {
        const parsed = parseLayoutAndAspectFromMessage(userMessage);
        const effectiveAspect = userAspectRatio ?? (parsed.dimensions && DIMENSIONS_TO_ASPECT[parsed.dimensions]);
        const effectiveLayoutId = userLayoutId ?? parsed.layoutId;

        const overrides = {};

        // Structured args take precedence over context
        if (argLayoutId !== undefined && argLayoutId !== null) {
          const resolved = resolveLayoutId(argLayoutId, argDimensions ? DIMENSIONS_TO_ASPECT[argDimensions] : effectiveAspect);
          if (resolved !== (baseImageRequest.layout_id ?? "auto_layout")) {
            overrides.layout_id = resolved;
          }
        } else if (effectiveLayoutId !== undefined && effectiveLayoutId !== null) {
          const resolved = resolveLayoutId(effectiveLayoutId, effectiveAspect);
          if (resolved !== (baseImageRequest.layout_id ?? "auto_layout")) {
            overrides.layout_id = resolved;
          }
        }

        if (argDimensions && argDimensions !== (baseImageRequest.dimensions ?? "1:1")) {
          overrides.dimensions = argDimensions;
        } else {
          const dims = effectiveAspect ? ASPECT_TO_DIMENSIONS[effectiveAspect] : parsed.dimensions;
          if (dims && dims !== (baseImageRequest.dimensions ?? "1:1")) {
            overrides.dimensions = dims;
          }
        }

        if (copy_updates && typeof copy_updates === "object" && Object.keys(copy_updates).some((k) => copy_updates[k] != null)) {
          const baseCopy = baseImageRequest.copy && typeof baseImageRequest.copy === "object" ? baseImageRequest.copy : {};
          overrides.copy = { ...baseCopy, ...copy_updates };
        }

        if (argObjective != null && argObjective !== (baseImageRequest.objective ?? "awareness")) {
          overrides.objective = argObjective;
        }

        if (add_edits?.length > 0) {
          const baseEdits = Array.isArray(baseImageRequest.edits) ? baseImageRequest.edits : [];
          overrides.edits = [...baseEdits, ...normalizeEdits(add_edits)];
        }

        if (Object.keys(overrides).length > 0) {
          if (emitSSE) emitSSE({ type: "thinking", step: "Applying your changes..." });
          const brand = brandToImageRequestBrand(brandKit);
          image_request = patchImageRequest(baseImageRequest, overrides, brand);
          advanceStep();
          if (emitSSE) emitSSE({ type: "thinking", step: "Preparing review..." });
          return JSON.stringify({
            message: "Proposal recorded. Tell the user to review and approve in the chat.",
            image_request,
            reason: reason || "User approved image request.",
          });
        }
      }

      if (emitSSE) emitSSE({ type: "thinking", step: "Building your prompt structure..." });
      image_request = await fillImageRequest({
        user_request,
        image_urls: urls,
        userAspectRatio,
        userLayoutId,
        brandKit,
        baseImageRequest,
        imageDescription: imageDescription || undefined,
      });
      advanceStep();

      // Keep "Preparing review" active — client will hide pipeline when ApprovalCard is shown
      if (emitSSE) emitSSE({ type: "thinking", step: "Preparing review..." });

      return JSON.stringify({
        message: "Proposal recorded. Tell the user to review and approve in the chat.",
        image_request,
        reason: reason || "User approved image request.",
      });
    },
  });
}

export { createProposeImageRequestTool };
