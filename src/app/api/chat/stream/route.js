/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 * Thin wrapper: auth, validation, load context, then delegate to streamHandler.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { buildCampaignAnalystPrompt, buildHomeActionsPrompt } from "@/lib/ai";
import { checkDailyLimit } from "@/lib/utils/rateLimit";
import { fetchUserData, fetchBrandContext } from "@/services/data-context";
import { fetchCampaignContext } from "@/services/meta";
import { buildBrandKit } from "@/lib/brand";
import { buildBusinessProfile, requiresNicheConfirmation } from "@/lib/ads/business/BusinessProfile";
import { extractBusinessMetricsFromText, extractAudienceTypeFromText, extractHasNoImagesFromText, extractBudgetWithPeriod, extractObjectiveFromText } from "@/lib/ads/business/extractBusinessMetrics";
import { getNextIntakeStep, getMissingIntakeSteps, brandKitToIntake } from "@/lib/ads/business/campaignCreationSchema";
import { detectCampaignIntent } from "@/lib/ads/business/detectCampaignIntent";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { runStreamController } from "./streamHandler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Pro: allow multi-step image pipelines to complete

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  Connection: "keep-alive",
};

/** Normalize to productImages array. Prefer productImages from request; fallback to imageUrls. */
function toProductImages(productImagesReq, imageUrls) {
  if (Array.isArray(productImagesReq) && productImagesReq.length > 0) {
    return productImagesReq.filter((p) => p?.url).map((p) => ({ url: p.url, imageName: p.imageName || "Image" }));
  }
  if (Array.isArray(imageUrls) && imageUrls.length > 0) {
    return imageUrls.map((url, i) => ({
      url: String(url),
      imageName: (typeof url === "string" && url.split("/").pop()?.split("?")[0]) || `Image ${i + 1}`,
    }));
  }
  return [];
}

export async function POST(request) {
  try {
    const tokenLimit = checkDailyLimit("chat_tokens");
    if (!tokenLimit.allowed) {
      return new Response(
        JSON.stringify({
          error: "Daily token limit reached",
          message: `Platform has used ${tokenLimit.current.toLocaleString()} of ${tokenLimit.limit.toLocaleString()} daily tokens. Try again tomorrow.`,
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      );
    }

    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    let {
      conversationId,
      content,
      mentions,
      model,
      aspectRatio,
      layoutId,
      imageUrls = [],
      productImages: productImagesFromRequest = [],
      hasNoImages = false,
    } = await request.json();
    if (!conversationId || !content) {
      return new Response(
        JSON.stringify({ error: "conversationId and content are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, title, total_tokens, metadata")
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .single();

    if (convError || !conversation) {
      return new Response(
        JSON.stringify({ error: "Conversation not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    const pendingSelection = conversation?.metadata?.pending_product_selection;
    const budgetFromContent = extractBudgetWithPeriod(content);
    const extractedBudgetFromContent =
      budgetFromContent && budgetFromContent.period !== "ambiguous"
        ? budgetFromContent.amountCents
        : null;
    if (pendingSelection?.image_urls?.length > 0 && (budgetFromContent?.amountCents ?? extractedBudgetFromContent) != null && imageUrls.length === 0 && productImagesFromRequest.length === 0) {
      imageUrls = pendingSelection.image_urls;
    }
    const productImagesThisTurn = toProductImages(productImagesFromRequest, imageUrls);
    const imageUrlsForMessage = productImagesThisTurn.map((p) => p.url);
    let imageUrlsForTools = imageUrlsForMessage;

    const { data: history } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    const campaignId = conversation.metadata?.campaign_id;
    let systemPromptOverride;
    let brandKit = null;
    let businessProfile = null;
    if (campaignId) {
      const { summary } = await fetchCampaignContext(campaignId, {});
      // TODO: Campaign prompt review
      systemPromptOverride = buildCampaignAnalystPrompt(summary || "");
      console.log("not going into campaign.")
    } else {
      // Extract AOV/margin from current message + recent user messages for this turn
      const recentUserText = [
        content,
        ...(history || [])
          .filter((m) => m.role === "user" && m.content)
          .slice(-3)
          .map((m) => m.content),
      ].join(" ");
      const extracted = extractBusinessMetricsFromText(recentUserText);
      const audienceType = extractAudienceTypeFromText(recentUserText) ?? conversation?.metadata?.business_profile?.audienceType;
      const budgetExtracted = extractBudgetWithPeriod(recentUserText);
      const budgetCents =
        budgetExtracted && budgetExtracted.period !== "ambiguous"
          ? budgetExtracted.amountCents
          : conversation?.metadata?.business_profile?.budgetCents;
      const budgetPeriod =
        budgetExtracted && budgetExtracted.period !== "ambiguous"
          ? budgetExtracted.period
          : conversation?.metadata?.business_profile?.budgetPeriod ?? "daily";
      const objective = extractObjectiveFromText(recentUserText) ?? conversation?.metadata?.business_profile?.objective;
      const hasNoProductImages = hasNoImages || extractHasNoImagesFromText(content);
      const hasProductImagesFromRequest = productImagesThisTurn.length > 0;

      const kit = await buildBrandKit(supabase, user.id);
      const brandKitIntake = brandKitToIntake(kit);
      const [businessProfile, brandContext] = await Promise.all([
        buildBusinessProfile(supabase, user.id, {
          brandKit: kit,
          conversationMetadata: {
            ...conversation?.metadata,
            business_profile: {
              ...(conversation?.metadata?.business_profile || {}),
              ...(extracted.AOV != null && { AOV: extracted.AOV }),
              ...(extracted.grossMarginPercent != null && { grossMarginPercent: extracted.grossMarginPercent }),
              ...(audienceType && { audienceType }),
              ...(budgetCents != null && { budgetAmount: budgetCents, budgetCents, budgetPeriod }),
              ...(objective && { objective }),
              ...(hasProductImagesFromRequest && { productImages: productImagesThisTurn }),
              ...(hasNoProductImages && !hasProductImagesFromRequest && { hasNoImages: true }),
              ...(brandKitIntake && { brandKit: brandKitIntake }),
            },
          },
        }),
        fetchBrandContext(supabase, user.id),
      ]);

      const existingProductImages = conversation?.metadata?.business_profile?.productImages;
      const productImagesToPersist =
        hasNoProductImages && !hasProductImagesFromRequest
          ? []
          : hasProductImagesFromRequest
            ? productImagesThisTurn
            : Array.isArray(existingProductImages)
              ? existingProductImages
              : [];
      const enrichedMetadata = {
        ...conversation?.metadata,
        business_profile: {
          ...(conversation?.metadata?.business_profile || {}),
          ...(extracted.AOV != null && { AOV: extracted.AOV }),
          ...(extracted.grossMarginPercent != null && { grossMarginPercent: extracted.grossMarginPercent }),
          ...(audienceType && { audienceType }),
          ...(budgetCents != null && { budgetCents, budgetPeriod }),
          ...(objective && { objective }),
          ...(hasProductImagesFromRequest && { productImages: productImagesThisTurn }),
          ...(hasNoProductImages && !hasProductImagesFromRequest && { hasNoImages: true }),
          productImages: productImagesToPersist,
          brandKit: brandKitIntake ?? null,
        },
      };
      brandKit = kit;
      const sensitiveNiche = requiresNicheConfirmation(businessProfile?.nicheCategory);
      systemPromptOverride = buildHomeActionsPrompt(brandContext, {
        sensitiveNiche,
        businessProfile: businessProfile || undefined,
      });

      const hasExtractedMetrics = Object.keys(extracted).length > 0;
      const hasExtractedAudienceType = extractAudienceTypeFromText(recentUserText) != null;
      const budgetExtractedFromRecent = extractBudgetWithPeriod(recentUserText);
      const hasExtractedBudget =
        budgetExtractedFromRecent != null && budgetExtractedFromRecent.period !== "ambiguous";
      const hasExtractedObjective = extractObjectiveFromText(recentUserText) != null;
      const hasExtractedProducts = hasNoProductImages || hasProductImagesFromRequest;
      const isContinuingWithSelection = /continue with selected images/i.test(content);
      const metadataToPersist = isContinuingWithSelection
        ? (() => {
            const { pending_product_selection, ...rest } = enrichedMetadata;
            return rest;
          })()
        : enrichedMetadata;
      if (hasExtractedMetrics || hasExtractedAudienceType || hasExtractedBudget || hasExtractedObjective || hasExtractedProducts || isContinuingWithSelection) {
        await supabase
          .from("conversations")
          .update({
            metadata: metadataToPersist,
            updated_at: new Date().toISOString(),
          })
          .eq("id", conversationId)
          .eq("user_id", user.id);
      }
      const mergedForTools = enrichedMetadata?.business_profile?.productImages ?? [];
      imageUrlsForTools =
        mergedForTools.length > 0
          ? mergedForTools.map((p) => (typeof p === "string" ? p : p?.url)).filter(Boolean)
          : imageUrlsForMessage;
      const intakeState = {
        budgetCents: enrichedMetadata?.business_profile?.budgetCents ?? enrichedMetadata?.business_profile?.budgetAmount,
        budgetPeriod: enrichedMetadata?.business_profile?.budgetPeriod ?? "daily",
        objective: enrichedMetadata?.business_profile?.objective,
        brandKit: enrichedMetadata?.business_profile?.brandKit,
        audienceType: enrichedMetadata?.business_profile?.audienceType,
        productImages: enrichedMetadata?.business_profile?.productImages ?? [],
        hasNoImages: enrichedMetadata?.business_profile?.hasNoImages,
      };
      const intent = detectCampaignIntent({
        content,
        recentUserText: recentUserText || content,
        budgetCents: intakeState.budgetCents,
        objective: intakeState.objective,
        intakeState,
        conversationMetadata: conversation?.metadata || {},
      });
      const nextStep = getNextIntakeStep(intakeState);
      const missingSteps = getMissingIntakeSteps(intakeState);
      const textQuestions = missingSteps.filter((s) => s === "budget");
      const budgetFromCurrentMsg = extractBudgetWithPeriod(content);
      const budgetJustProvided =
        budgetFromCurrentMsg != null && budgetFromCurrentMsg.period !== "ambiguous";
      const budgetAmbiguousInContent =
        budgetFromCurrentMsg?.period === "ambiguous" && budgetFromCurrentMsg?.amountCents;

      if (intent === "soft_campaign") {
        systemPromptOverride += `

CLARIFICATION: User showed soft or ambiguous interest in ads. Ask them to confirm: are they looking to create a campaign and run ads? If yes, invite them to share their budget. Do NOT start intake or call ask_audience_type until they confirm.`;
      } else if (intent === "campaign_creation" && budgetAmbiguousInContent && textQuestions.includes("budget")) {
        const dollars = (budgetAmbiguousInContent / 100).toFixed(0);
        systemPromptOverride += `\n\nBUDGET CLARIFICATION: User gave $${dollars} but it's unclear if daily or total.
Ask exactly: "Is that $${dollars}/day or $${dollars} total for the campaign?" Add: "Knowing the full budget helps me plan the best allocation for conversions."
Do NOT assume daily. Do NOT proceed to ask_audience_type or propose_campaign_draft until they clarify. Stay on this step.`;
      } else if (intent === "campaign_creation" && textQuestions.length > 0) {
        const businessName = kit?.business_name || null;
        const collected = [];
        if (intakeState.budgetCents > 0) {
          const per = intakeState.budgetPeriod === "total" ? " total" : "/day";
          collected.push(`budget ($${(intakeState.budgetCents / 100).toFixed(0)}${per})`);
        }
        const collectedLine = collected.length > 0 ? `Collected: ${collected.join(", ")}. ` : "";
        const personalization = businessName
          ? `Confirm their intent and ask what their budget is. E.g. "Great, let's create some ads for ${businessName}. What's your budget?" Avoid "Want to get X in front of" or "I see you want to run ads for X." Avoid stiff phrases like "Need two things" or "I'll need a few details."`
          : "Confirm their intent and ask what their budget is. E.g. 'Great, let's create some ads. What's your budget?' Avoid stiff phrasing like 'Need two things' or 'I'll need a few details.'";
        systemPromptOverride += `\n\nCAMPAIGN INTAKE: ${collectedLine}Missing: ${textQuestions.join(", ")}. ${personalization} Ask ONLY for the missing items—nothing else.

RESPONSE FORMAT (keep it clean):
- One intro sentence, then ask what their budget is. No bullet list. No filler like "Just need to know:" or "Here are the details I need."
- Example: "Great, let's create some ads for X. What's your budget?"

Do NOT call ask_audience_type or ask_product_images in this message. Those tools are for LATER, only after budget is provided. Do NOT call propose_campaign_draft until all are set.`;
      } else if (intent === "campaign_creation" && nextStep === "brand_kit") {
        systemPromptOverride += "\n\nCAMPAIGN INTAKE: Brand kit not set up. Direct user to Settings → Brand. Do NOT call ask_audience_type or propose_campaign_draft until they've set it up.";
      } else if (intent === "campaign_creation" && nextStep === "audience_type") {
        const adequacy = getBudgetAdequacySuggestion({
          budgetCents: intakeState.budgetCents,
          budgetPeriod: intakeState.budgetPeriod ?? "daily",
          objective: intakeState.objective || "OUTCOME_LEADS",
        });
        let intro;
        if (adequacy.message) {
          const periodLabel = intakeState.budgetPeriod === "total" ? " total" : "/day";
          intro =
            `User's budget: $${((intakeState.budgetCents ?? 0) / 100).toFixed(0)}${periodLabel}. You MUST include this budget education in your response (before asking about audience): ${adequacy.message} ` +
            `Then ask how they want to get started (Fresh vs Lookalike) and call ask_audience_type. Do NOT give a terse "Got it" or skip the education—weave it in or state it. User decides; we proceed either way.`;
        } else if (budgetJustProvided) {
          intro =
            "User JUST provided budget. Brief acknowledgment (e.g. 'Got it. $X/day works.'), then ask how they want to get started (Fresh vs Lookalike), then call ask_audience_type. No preamble. Do NOT propose_campaign_draft until they select.";
        } else {
          intro =
            "Budget is collected. Ask how they want to get started, then call ask_audience_type IN THIS RESPONSE. Do NOT ask for budget. Do NOT propose_campaign_draft until they select.";
        }
        systemPromptOverride += `\n\nAUDIENCE TYPE: ${intro}`;
        if (adequacy.message) {
          systemPromptOverride += `\n\nBUDGET EDUCATION (you MUST include this before asking about audience): ${adequacy.message} Do NOT skip. User decides; we proceed either way.`;
        }
      } else if (intent === "campaign_creation" && nextStep === "product_images") {
        if (intakeState.audienceType === "lookalike") {
          systemPromptOverride += "\n\nAUDIENCE TYPE: User selected lookalike. Do NOT call propose_campaign_draft. CONVEY: We'll support lookalike audiences later—not available yet. Offer to help with something else. One sentence each. Stay brief. Do NOT imply we can build it now.";
        } else {
          systemPromptOverride += "\n\nAUDIENCE TYPE: Fresh. PRODUCT IMAGES not set. Proceed IMMEDIATELY—call ask_product_images in THIS response. Ask which products they want to advertise; advise drag images or type @ to tag assets. The UI shows 'I have no product images' option. One brief intro, then call. Do NOT wait for the user to send another message.";
        }
      } else if (intent === "campaign_creation") {
        const audienceTypeState = intakeState.audienceType;
        const hasProductImages = (intakeState.productImages?.length ?? 0) > 0;
        const justConfirmedProductSelection =
          /continue with selected images/i.test(content) && productImagesThisTurn.length > 0;
        const isUpdatingBudgetForProductSelection =
          pendingSelection?.image_urls?.length > 0 &&
          extractedBudgetFromContent != null &&
          hasProductImages;
        if (audienceTypeState === "lookalike") {
          systemPromptOverride += "\n\nAUDIENCE TYPE: User selected lookalike. Do NOT call propose_campaign_draft. CONVEY: We'll support lookalike audiences later—not available yet. Offer to help with something else. One sentence each. Stay brief. Do NOT imply we can build it now.";
        } else if (intakeState.hasNoImages) {
          systemPromptOverride += "\n\nAUDIENCE TYPE: Fresh. PRODUCT IMAGES: User has no images. Do NOT call propose_campaign_draft. CONVEY: We'll support campaigns without product imagery later—not available yet. Offer to help with something else. One sentence each. Stay brief. Do NOT imply we can build it now.";
        } else if (justConfirmedProductSelection) {
          systemPromptOverride += "\n\nPRODUCT SELECTION: User just confirmed which images to use. Call propose_campaign_draft IN THIS RESPONSE. Do NOT wait for another message.";
        } else if (isUpdatingBudgetForProductSelection) {
          const budgetDollars = (extractedBudgetFromContent / 100).toFixed(0);
          systemPromptOverride += `\n\nBUDGET UPDATE: User increased budget to $${budgetDollars}/day. They have ${pendingSelection.image_urls.length} product images. Call propose_campaign_draft IN THIS RESPONSE with budget_total_cents=${extractedBudgetFromContent} to show updated product recommendations. Do NOT wait for another message.`;
        } else {
          systemPromptOverride += "\n\nAUDIENCE TYPE: Fresh. PRODUCT IMAGES: Set. You may call propose_campaign_draft when user wants to create a campaign (budget already collected).";
        }
      }
      if (conversation?.metadata?.pending_image_request) {
        systemPromptOverride += "\n\nDRAFT AVAILABLE: The user previously rejected an image request. It is saved as a draft. When they say 'continue', 'change X', or 'revise', use is_edit=true.";
      }
      if (conversation?.metadata?.campaign_draft_id) {
        systemPromptOverride += `\n\nCONFIRMED CAMPAIGN DRAFT: campaign_draft_id=${conversation.metadata.campaign_draft_id}. Creatives are auto-generated after draft approval. If the user asks to regenerate creatives or try a different angle, call propose_creative_batch with draft_id="${conversation.metadata.campaign_draft_id}".`;
      }
      if (
        intent === "campaign_creation" &&
        (intakeState.budgetCents ?? 0) > 0 &&
        budgetJustProvided &&
        nextStep !== "audience_type"
      ) {
        const adequacy = getBudgetAdequacySuggestion({
          budgetCents: intakeState.budgetCents,
          budgetPeriod: intakeState.budgetPeriod ?? "daily",
          objective: intakeState.objective || "OUTCOME_LEADS",
        });
        if (adequacy.message) {
          systemPromptOverride += `\n\nBUDGET EDUCATION (you MUST include this): ${adequacy.message} Do NOT skip this. Present as helpful context; user decides. Then continue with the next step.`;
        }
      }
      if (
        intent === "campaign_creation" &&
        nextStep === "audience_type" &&
        (intakeState.budgetCents ?? 0) > 0
      ) {
        const adequacyAtAudience = getBudgetAdequacySuggestion({
          budgetCents: intakeState.budgetCents,
          budgetPeriod: intakeState.budgetPeriod ?? "daily",
          objective: intakeState.objective || "OUTCOME_LEADS",
        });
        if (adequacyAtAudience.message) {
          systemPromptOverride += `\n\n=== CRITICAL - YOUR NEXT RESPONSE MUST INCLUDE ===
Before asking about audience type, you MUST say this to the user: ${adequacyAtAudience.message}
Do NOT skip this. The user's budget ($${((intakeState.budgetCents ?? 0) / 100).toFixed(0)} ${intakeState.budgetPeriod === "total" ? "total" : "/day"}) is below recommended. Surface the education, then ask how they want to get started.`;
        }
      }
      if (conversation?.metadata?.last_proposed_campaign_draft?.draft_summary) {
        const d = conversation.metadata.last_proposed_campaign_draft.draft_summary;
        const audiences = (d.ad_sets || []).map((a) => a.name).join("; ");
        const budgetCents = d.budget_total_cents ?? conversation?.metadata?.business_profile?.budgetCents;
        const objRaw = d.objective_raw || (d.objective === "Sales" ? "OUTCOME_SALES" : d.objective === "Leads" ? "OUTCOME_LEADS" : "OUTCOME_LEADS");
        systemPromptOverride += `\n\nPENDING CAMPAIGN DRAFT (user has not approved yet):
- campaign_name: "${d.campaign_name || ""}"
- budget_total_cents: ${budgetCents ?? "ask user"}
- budget_type: "daily"
- objective (current): ${objRaw}
- Audiences: ${audiences || "—"}
CRITICAL: When user says "change objective to X", "switch to sales", "use sales", "I want leads", "keep leads", etc—call propose_campaign_draft IMMEDIATELY with campaign_name, budget_total_cents, budget_type: "daily", objective: OUTCOME_SALES or OUTCOME_LEADS (match what they asked for). Pass user_insists_on_objective: true when they explicitly want Sales or Leads despite our budget-based recommendation—we honor it and surface the truth. Do NOT just reply in chat—call the tool. When they ask questions (why, what does X mean), answer in chat—do NOT call the tool.`;
      }
    }

    console.log("Built brand kit: ", brandKit);
    console.log("systempPromptOverride: ", systemPromptOverride)

    const userData = systemPromptOverride ? null : await fetchUserData(supabase, user.id, mentions);
    console.log("userData: ", userData)

    const { data: userMessage, error: userMsgError } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "user",
        content,
        metadata: { mentions, ...(imageUrlsForMessage?.length > 0 && { image_urls: imageUrlsForMessage }) },
      })
      .select()
      .single();

    if (userMsgError) {
      console.error("Failed to save user message:", userMsgError);
      return new Response(
        JSON.stringify({ error: "Failed to save message" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          await runStreamController({
            controller,
            encoder,
            userMessage,
            content,
            history: history || [],
            systemPromptOverride: systemPromptOverride || null,
            userData,
            mentions: mentions || {},
            useTools: Boolean(systemPromptOverride),
            model: model || null,
            aspectRatio: aspectRatio || null,
            layoutId: layoutId || null,
            imageUrls: imageUrlsForTools || [],
            brandKit,
            businessProfile,
            userId: user.id,
            conversationId,
            conversation,
            supabase,
          });
        } catch (error) {
          console.error("Streaming error:", error);
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`)
            );
            controller.close();
          } catch (_) {
            // controller may already be closed (client disconnected)
          }
        }
      },
    });

    return new Response(stream, { headers: SSE_HEADERS });
  } catch (error) {
    console.error("Chat Stream API Error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to process message", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

