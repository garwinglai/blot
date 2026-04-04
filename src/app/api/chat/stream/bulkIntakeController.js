/**
 * Bulk Intake Controller — short-circuit path for plan generation.
 * When user submits all 5 intake answers at once, skip normal AI streaming
 * and go directly to propose_plan_document with pre-filled fields.
 */

import { randomUUID } from "crypto";
import { streamTextWithFallback } from "@/lib/ai/core";
import { buildToolsForMode } from "@/lib/ai/tools/buildToolsForMode";
import { prefillPlanFields } from "@/lib/ads/business/prefillPlanFields";
import { incrementUsage } from "@/lib/utils/rateLimit";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { refreshBenchmarksIfStale } from "@/lib/ads/business/benchmarkRefresh";
import { runRevisionController } from "./revisionController";

export async function runBulkIntakeController({
  controller,
  encoder,
  userMessage,
  intakeBulkAnswers,
  brandKit,
  businessProfile,
  supabase,
  userId,
  conversationId,
  conversation,
  userEmail,
  history,
}) {
  const safeEnqueue = (data) => {
    try {
      controller.enqueue(typeof data === "string" ? encoder.encode(data) : data);
      return true;
    } catch (_) {
      return false;
    }
  };
  const emitSSE = (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {}
  };

  emitSSE({ type: "user_message", message: userMessage });
  emitSSE({ type: "thinking", step: "Building your campaign plan..." });
  refreshBenchmarksIfStale(supabase, userId).catch(() => {});

  // 1. Record all answers in a single batch DB write
  const existingMeta = conversation?.metadata || {};
  const oldAnswers = existingMeta?.intake_state?.answers || null;
  const existingPlanId = existingMeta?.active_plan_id || null;
  const intakeState = {
    status: "complete",
    answers: intakeBulkAnswers,
    completed_at: new Date().toISOString(),
  };
  await supabase
    .from("conversations")
    .update({
      metadata: { ...existingMeta, intake_state: intakeState },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  // ── Revision path: if existing draft plan, use lighter update flow ──
  if (existingPlanId && oldAnswers) {
    const { data: existingPlan } = await supabase
      .from("campaign_plans")
      .select("id, plan_data, status")
      .eq("id", existingPlanId)
      .eq("user_id", userId)
      .eq("status", "draft")
      .single();

    if (existingPlan?.plan_data) {
      console.info(`[BulkIntake] Revision detected — using fast revision path for plan ${existingPlan.id}`);
      return runRevisionController({
        controller, encoder, userMessage, intakeBulkAnswers, brandKit, businessProfile,
        supabase, userId, conversationId, conversation, userEmail, history,
        existingPlanId: existingPlan.id, existingPlanData: existingPlan.plan_data, oldAnswers,
      });
    }
  }

  // ── First-time path (unchanged) ──

  // 2. Separate additional notes from core intake answers
  const { additional_notes, ...coreAnswers } = intakeBulkAnswers;

  // 3. Pre-fill deterministic fields from intake answers + brand kit
  const prefilled = prefillPlanFields(coreAnswers, brandKit);

  // 4. Build plan-only tools
  const tools = buildToolsForMode("plan", {
    brandKit,
    businessProfile,
    supabase,
    userId,
    emitSSE,
    conversationId,
    requestImageUrls: [],
    userMessage: "Generate campaign plan from intake answers",
  });
  const planOnlyTools = { propose_plan_document: tools.propose_plan_document };

  // 5. Format conversation history as context (capped at last 30 messages)
  let conversationContext = "";
  const validHistory = (history || []).filter(m => m.content && m.content.trim());
  const relevant = validHistory.slice(-31, -1); // last 30 before the submit message
  if (relevant.length > 0) {
    const formatted = relevant
      .map(m => `${m.role === "user" ? "User" : "Blot"}: ${m.content}`)
      .join("\n\n");
    conversationContext = `\n\n## Prior Conversation\nThe user had the following conversation before submitting their intake answers. Reflect on any strategy, creative angles, audience insights, product focus, hooks, tone preferences, budget reasoning, or constraints discussed. Use these to inform your plan — the plan should feel like a natural continuation of this conversation, not a generic template.\n\n${formatted}`;
    console.log(`[plan] Injecting ${relevant.length} messages as conversation context`);
  }

  // 6. Build system prompt with pre-filled fields
  const answersContext = Object.entries(coreAnswers)
    .map(([q, a]) => `${q}: ${JSON.stringify(a)}`)
    .join("\n");

  const notesBlock = additional_notes
    ? `\n\nADDITIONAL USER NOTES (incorporate into plan strategy and creative):\n"${additional_notes}"`
    : "";

  const planSystem = `You are Planner Blot, a campaign planning specialist. The user completed all intake questions. Here are their answers:
${answersContext}

Brand: ${brandKit?.business_name || "Unknown business"}
Website: ${brandKit?.website_url || "Not provided"}
${notesBlock}${conversationContext}

USE THESE PRE-FILLED VALUES EXACTLY (do not change these):
${JSON.stringify(prefilled, null, 2)}

Call propose_plan_document with the pre-filled values above, plus generate creative content:
- creative_angles, creative_tone, key_messages
- hooks, headlines, primary_text
- hypothesis, rationale
- trust_builders, learning_phase, decision_whys
Make all creative content specific to this business and its products.`;

  // 6. Force AI to call propose_plan_document
  let planDocument = null;
  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };

  try {
    const { result } = streamTextWithFallback("chat", {
      system: planSystem,
      messages: [{ role: "user", content: "Generate my campaign plan." }],
      tools: planOnlyTools,
      toolChoice: { type: "tool", toolName: "propose_plan_document" },
      maxSteps: 1,
      maxTokens: 16000,
      // Disable extended thinking — Anthropic rejects forced toolChoice with thinking enabled
      providerOptions: {
        anthropic: { thinking: { type: "disabled" } },
      },
    });

    for await (const part of result.fullStream) {
      if (part.type === "tool-call") {
        console.info(`[BulkIntake] tool-call: ${part.toolName}`);
      } else if (part.type === "tool-result") {
        const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
        try {
          const parsed = JSON.parse(output);
          if (part.toolName === "propose_plan_document" && parsed.plan_id) {
            planDocument = { plan_id: parsed.plan_id, plan_data: parsed.plan_data };
            emitSSE({ type: "plan_document", data: planDocument });
            emitSSE({ type: "thinking_done" });
            console.info(`[BulkIntake] Plan document created: ${parsed.plan_id}`);
          } else if (parsed.error) {
            console.error(`[BulkIntake] propose_plan_document error: ${parsed.error}`);
          }
        } catch (_) {}
      } else if (part.type === "text-delta") {
        fullContent += part.text;
        emitSSE({ type: "chunk", content: part.text });
      }
    }

    const usage = await result.usage;
    tokens = {
      prompt: usage?.promptTokens || 0,
      completion: usage?.completionTokens || 0,
      total: usage?.totalTokens || 0,
    };
  } catch (err) {
    console.error("[BulkIntake] Plan generation failed:", err.message);
  }

  // Fallback text if plan was created but no AI text
  if (planDocument && !fullContent.trim()) {
    fullContent = "Here's your campaign plan — take a look and let me know if you'd like to change anything.";
    emitSSE({ type: "chunk", content: fullContent });
  } else if (!planDocument && !fullContent.trim()) {
    fullContent = "I ran into an issue generating your plan. Let me know if you'd like to try again.";
    emitSSE({ type: "chunk", content: fullContent });
  }

  fullContent = stripXmlFromContent(fullContent);
  if (tokens.total > 0) incrementUsage("chat_tokens", tokens.total, userEmail);

  // Build message metadata
  const messageMetadata = {
    mode: "plan",
    ...(planDocument && { plan_id: planDocument.plan_id, plan_data: planDocument.plan_data }),
  };

  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId,
    role: "assistant",
    content: fullContent,
    tokens_prompt: tokens.prompt,
    tokens_completion: tokens.completion,
    tokens_total: tokens.total,
    created_at: new Date().toISOString(),
    metadata: messageMetadata,
  };

  try {
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`));
    controller.close();
  } catch (_) {}

  // Persist in background
  supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: fullContent,
      tokens_prompt: tokens.prompt,
      tokens_completion: tokens.completion,
      tokens_total: tokens.total,
      metadata: messageMetadata,
    })
    .select()
    .single()
    .then(({ error }) => {
      if (error) console.error("Failed to save assistant message:", error);
    });

  // Update conversation metadata with active plan
  const convUpdates = {
    total_tokens: (conversation.total_tokens || 0) + tokens.total,
    updated_at: new Date().toISOString(),
  };
  if (planDocument?.plan_id) {
    const { data: freshConv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .single();
    convUpdates.metadata = {
      ...(freshConv?.metadata || conversation.metadata || {}),
      active_plan_id: planDocument.plan_id,
    };
  }
  supabase.from("conversations").update(convUpdates).eq("id", conversationId).then(() => {});
}
