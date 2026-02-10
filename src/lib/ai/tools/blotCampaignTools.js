/**
 * Blot AI tools for the home chat.
 * - propose_* tools: proposals requiring user approval (campaign actions)
 * - Other tools: execute immediately and return results to the AI
 *
 * Use buildBlotTools(imageModel) to get the tools object with the user's image model preference baked in.
 */

import { tool } from "ai";
import { z } from "zod";
import { generateImage } from "@/services/fal/generate";
import { selectAngles } from "@/lib/ads/pipeline/angles/selectAngles";
import { ANGLE_TYPES } from "@/lib/ads/pipeline/angles/angleTypes";
import { runCreativeTestBatch, runQuickPipeline } from "@/lib/ads/pipeline/quickPipeline";
import { editImage } from "@/services/fal/edit";
import { compositeTypography } from "@/lib/ads/pipeline/steps/typography";
import { generateCreatives } from "@/lib/ads/pipeline/v2";

const TOOL_RESULT_MESSAGE =
  "Proposal recorded. Tell the user to review and approve in the chat.";

/**
 * Fuzzy-match a product name against brand kit assets.
 * Returns the matching asset's file_name or description for hero selection.
 */
function matchProductAsset(brandKit, productName) {
  if (!brandKit?.assets?.length || !productName) return productName;
  const needle = productName.toLowerCase();
  const match = brandKit.assets.find((a) => {
    const name = (a.file_name || "").toLowerCase();
    const desc = (a.description || "").toLowerCase();
    const cat = (a.asset_category || "").toLowerCase();
    return (
      name.includes(needle) ||
      desc.includes(needle) ||
      needle.includes(name.replace(/\.[^.]+$/, "")) // strip extension
    );
  });
  return match ? match.file_name : productName;
}

// ── Proposal tools (static — don't depend on runtime config) ─────────

const proposalTools = {
  propose_create_campaign: tool({
    description:
      "Propose creating a new campaign in Meta (as a draft). Only call when you have: ad account id (or use the connected account), campaign name, and objective. If the user did not specify budget or other optional fields, you may omit them or ask in your reply. Include a short reason for the approval card.",
    inputSchema: z.object({
      adAccountId: z.string().optional().describe("Meta ad account ID (e.g. act_123). Omit to use the user's connected account."),
      name: z.string().describe("Campaign name"),
      objective: z.string().describe("Meta objective, e.g. OUTCOME_LEADS, OUTCOME_TRAFFIC, OUTCOME_ENGAGEMENT, OUTCOME_AWARENESS, OUTCOME_SALES"),
      dailyBudget: z.number().optional().describe("Daily budget in cents"),
      lifetimeBudget: z.number().optional().describe("Lifetime budget in cents"),
      reason: z.string().describe("Short reason for the approval card (e.g. 'Create Q2 lead gen campaign as requested')"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_duplicate_campaign: tool({
    description:
      "Propose duplicating an existing campaign (copy as draft). Only call when you have the source campaign id (from context or user). Include a short reason for the approval card.",
    inputSchema: z.object({
      sourceCampaignId: z.string().describe("Meta campaign ID to copy"),
      deepCopy: z.boolean().optional().describe("Copy ad sets and ads too. Only use for campaigns with 3 or fewer ads; omit for larger campaigns."),
      renamePrefix: z.string().optional(),
      renameSuffix: z.string().optional(),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_update_campaign: tool({
    description:
      "Propose updating a campaign (name, budget, or status to PAUSED/ARCHIVED). Do NOT use this to set status to ACTIVE; use propose_push_campaign for going live. Only call when you have the campaign id and the updates. Include a short reason.",
    inputSchema: z.object({
      campaignId: z.string().describe("Meta campaign ID to update"),
      updates: z.object({
        name: z.string().optional(),
        status: z.enum(["PAUSED", "ARCHIVED"]).optional().describe("Use PAUSED or ARCHIVED only; for going live use propose_push_campaign"),
        dailyBudget: z.number().optional().describe("Daily budget in cents"),
        lifetimeBudget: z.number().optional().describe("Lifetime budget in cents"),
      }),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_push_campaign: tool({
    description:
      "Propose turning a draft campaign live (set status to ACTIVE). Only call when the user has confirmed they want to go live. Include a short reason.",
    inputSchema: z.object({
      campaignId: z.string().describe("Meta campaign ID to turn on"),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),
};

// ── Factory: builds tools with runtime context ───────────────────────

/**
 * Build the full tools object for the home chat.
 * @param {string|null} imageModel - User's image model preference ("recraft-v3", "flux-pro", "nano-banana-pro", or "auto"/null)
 * @param {string|null} userAspectRatio - User-selected aspect ratio ("square", "portrait_4x5", "story", "landscape", or null)
 * @param {Object|null} brandKit - Structured brand data (null until Phase 1 buildBrandKit is implemented)
 * @param {Object|null} supabase - Supabase client for DB/storage operations
 * @param {string|null} userId - Authenticated user ID
 * @returns {Object} Tools object for Vercel AI SDK
 */
export function buildBlotTools(imageModel = null, userAspectRatio = null, brandKit = null, supabase = null, userId = null) {
  return {
    ...proposalTools,

    generate_ad_image: tool({
      description:
        "Generate an ad image using AI. Call when the user asks for an ad image, social media visual, or creative concept. Write a detailed prompt that incorporates the brand's colors, style, audience, and any specific instructions from the user. You MUST classify the style to pick the right model. The result contains the image URL — display it using markdown.",
      inputSchema: z.object({
        prompt: z.string().describe("Detailed image generation prompt. Include subject, colors, mood, composition. Be specific and visual."),
        style: z.enum(["photo", "design", "concept"]).describe(
          "Image style category — determines which AI model generates the image. " +
          "photo: photorealistic images (headshots, real estate, lifestyle, product photos, food). " +
          "design: graphic design / Canva-style (ad creatives, social posts, banners, text-heavy layouts, logos, illustrations). " +
          "concept: quick concept art or brainstorming sketches."
        ),
        format: z.enum(["square", "portrait_4x5", "story", "landscape"]).default("square").describe("Image format: square (1:1 — Feed), portrait_4x5 (4:5 — Feed optimized), story (9:16 — Stories/Reels), landscape (16:9 — Video/Widescreen)"),
      }),
      execute: async ({ prompt, style, format }) => {
        try {
          const finalFormat = userAspectRatio || format;
          const result = await generateImage({
            prompt,
            imageSize: finalFormat,
            style,
            modelId: imageModel,
          });
          const url = result.images?.[0]?.url;
          if (!url) return JSON.stringify({ error: "No image generated" });
          return JSON.stringify({ image_url: url, format, style, model_used: result.modelUsed });
        } catch (err) {
          console.error("[generate_ad_image] Error:", err.message);
          return JSON.stringify({ error: err.message || "Image generation failed" });
        }
      },
    }),

    // ── Creative generation tools (two-round selection flow) ──────────

    generate_creative_test: tool({
      description:
        "Generate a batch of ad creatives testing different strategic angles. This is Round 1 of the creative testing flow. " +
        "IMPORTANT: Do NOT call this tool until the user has specified which product to feature. " +
        "If the user says 'create ads' without naming a product, ask them first — they can use @ to reference a product image. " +
        "Generates 1 image per angle (3-4 angles based on budget). Each angle gets a different layout template. " +
        "After showing results, ask: 'Which direction resonates? I can generate more variations of your favorite.'",
      inputSchema: z.object({
        ad_goal: z.enum(["awareness", "conversion", "promo"]).default("awareness").describe("Campaign objective"),
        format: z.enum(["square", "portrait", "landscape", "story"]).default("square").describe("Ad format"),
        product_name: z.string().describe("The product to feature in the ad. Must be provided by the user — never auto-select."),
        daily_budget: z.number().optional().describe("Daily budget in dollars (determines number of angles: <$20=2, $20-50=3, $50+=4)"),
        funnel_stage: z.enum(["cold", "warm", "hot"]).default("cold").describe("Audience temperature — cold: new audiences, warm: retargeting, hot: converters"),
        promo_text: z.string().optional().describe("Promo text like '20% OFF' or 'Free Shipping'"),
      }),
      execute: async ({ ad_goal, format, product_name, daily_budget, funnel_stage, promo_text }) => {
        if (!brandKit) return JSON.stringify({ error: "Brand kit not set up. Please complete your brand profile first." });
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Select angles
          const { angles, tier, reasoning } = selectAngles({
            dailyBudget: daily_budget,
            funnelStage: funnel_stage,
            adGoal: ad_goal,
            hasPromoText: !!promo_text,
          });

          console.log(`[generate_creative_test] ${reasoning}`);

          // Match product_name to asset if provided
          const product_focus = product_name ? matchProductAsset(brandKit, product_name) : null;

          // Run batch
          const result = await runCreativeTestBatch(
            { brandKit, ad_goal, format, product_focus, promo_text, angles },
            supabase,
            userId
          );

          // Build response for the AI
          const successAds = result.variations.filter((v) => v.status === "generated");
          const imageMarkdown = successAds
            .map((v, i) => `**#${i + 1} — ${v.angle_name}**\n![${v.angle_name}](${v.image_url})`)
            .join("\n\n");

          return JSON.stringify({
            type: "creative_test_batch",
            batch_id: result.batch_id,
            angles: result.angles,
            format,
            ad_goal,
            success_count: result.success_count,
            total_count: result.total_count,
            duration_ms: result.duration_ms,
            variations: result.variations,
            display_markdown: imageMarkdown,
            budget_tier: tier.label,
          });
        } catch (err) {
          console.error("[generate_creative_test] Error:", err.message);
          return JSON.stringify({ error: err.message || "Creative test generation failed" });
        }
      },
    }),

    generate_winner_variations: tool({
      description:
        "Generate 3 variations of a winning ad angle. This is Round 2 of the creative testing flow. " +
        "Call after the user picks a favorite from generate_creative_test. " +
        "Creates 3 new executions of the SAME strategic angle with different templates, copy, and backgrounds. " +
        "After showing results, ask: 'Ready to push your favorites to Meta? Or want to edit any of these first?'",
      inputSchema: z.object({
        ad_id: z.string().describe("The ad ID of the winning creative from Round 1"),
        format: z.enum(["square", "portrait", "landscape", "story"]).default("square").describe("Ad format"),
      }),
      execute: async ({ ad_id, format }) => {
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Load the winning ad's data
          const { data: winningAd, error: fetchError } = await supabase
            .from("generated_ads")
            .select("id, pipeline_data, metadata, copy_data, branding_id")
            .eq("id", ad_id)
            .eq("user_id", userId)
            .single();

          if (fetchError || !winningAd) {
            return JSON.stringify({ error: "Ad not found or access denied" });
          }

          const pipelineData = winningAd.pipeline_data || {};
          const winningAngle = pipelineData.creative_angle || winningAd.metadata?.creative_angle;
          const ad_goal = pipelineData.params?.ad_goal || "awareness";
          const product_focus = pipelineData.params?.product_focus || null;
          const promo_text = pipelineData.params?.promo_text || null;

          if (!winningAngle) {
            return JSON.stringify({ error: "Could not determine the angle of this ad. Please specify which angle you'd like more variations of." });
          }

          // Generate 3 variations of the same angle
          const variations = [];
          const errors = [];

          for (let i = 0; i < 3; i++) {
            try {
              const result = await runQuickPipeline(
                {
                  brandKit,
                  ad_goal,
                  format,
                  product_focus,
                  promo_text,
                  creative_angle: winningAngle,
                  // No shared analysis/hero — each variation gets fresh creative decisions
                },
                supabase,
                userId
              );

              variations.push({
                id: result.id,
                angle: winningAngle,
                angle_name: ANGLE_TYPES[winningAngle]?.name || winningAngle,
                image_url: result.image_url,
                duration_ms: result.duration_ms,
                status: "generated",
              });
            } catch (err) {
              console.error(`[generate_winner_variations] Variation ${i + 1} failed:`, err.message);
              errors.push(err.message);
            }
          }

          const imageMarkdown = variations
            .map((v, i) => `**Variation ${i + 1}** (${v.angle_name})\n![Variation ${i + 1}](${v.image_url})`)
            .join("\n\n");

          return JSON.stringify({
            type: "winner_variations",
            generation_type: "winner_variation",
            parent_ad_id: ad_id,
            winning_angle: winningAngle,
            angle_name: ANGLE_TYPES[winningAngle]?.name || winningAngle,
            format,
            variations,
            success_count: variations.length,
            total_count: 3,
            errors: errors.length > 0 ? errors : undefined,
            display_markdown: imageMarkdown,
          });
        } catch (err) {
          console.error("[generate_winner_variations] Error:", err.message);
          return JSON.stringify({ error: err.message || "Winner variations failed" });
        }
      },
    }),

    // ── Edit tools ───────────────────────────────────────────────────

    edit_ad_text: tool({
      description:
        "Edit the text (headline, subhead, or CTA) of a generated ad. Does NOT change the image/visual — only updates text overlays. " +
        "The ad is re-rendered with new text on the existing base composite. Takes 3-5 seconds. " +
        "Call when the user wants to change copy, headline, CTA text, or wording of an existing ad.",
      inputSchema: z.object({
        ad_id: z.string().describe("The generated ad ID to edit"),
        headline: z.string().optional().describe("New headline text (leave empty to keep current)"),
        subhead: z.string().optional().describe("New subhead/body text (leave empty to keep current)"),
        cta: z.string().optional().describe("New CTA text (leave empty to keep current)"),
      }),
      execute: async ({ ad_id, headline, subhead, cta }) => {
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Load ad data
          const { data: ad, error: fetchError } = await supabase
            .from("generated_ads")
            .select("id, pipeline_data, copy_data, image_url")
            .eq("id", ad_id)
            .eq("user_id", userId)
            .single();

          if (fetchError || !ad) {
            return JSON.stringify({ error: "Ad not found or access denied" });
          }

          const pipelineData = ad.pipeline_data || {};
          const baseCompositeUrl = pipelineData.base_composite_url;

          if (!baseCompositeUrl) {
            return JSON.stringify({ error: "This ad doesn't support text editing (no base composite saved). Try regenerating it." });
          }

          // Update copy data
          const currentCopy = ad.copy_data || {};
          const newCopy = { ...currentCopy };
          if (headline !== undefined) newCopy.headline = headline;
          if (subhead !== undefined) newCopy.subhead = subhead;
          if (cta !== undefined) newCopy.cta = cta;

          // Fetch base composite buffer
          const response = await fetch(baseCompositeUrl);
          if (!response.ok) {
            return JSON.stringify({ error: "Failed to fetch base composite image" });
          }
          const baseBuffer = Buffer.from(await response.arrayBuffer());

          // Re-render typography on base composite
          const context = {
            copy: newCopy,
            canvas: pipelineData.canvas,
            layout: pipelineData.layout,
            creativeDirection: pipelineData.creative_direction,
            brandKit,
            typographyDecisions: pipelineData.typography_decisions,
          };

          // Import typography rendering
          const { renderTypographyStep: renderTypo } = await import("@/lib/ads/pipeline/steps/typography");
          const typoResult = await renderTypo(context);

          // Merge typography onto base
          let finalBuffer = baseBuffer;
          if (typoResult?.typography?.layers) {
            const mergeResult = await compositeTypography(
              baseBuffer,
              typoResult.typography.layers,
              context
            );
            if (mergeResult?.buffer) finalBuffer = mergeResult.buffer;
          }

          // Save new image
          const { saveComposite: saveFinal } = await import("@/lib/ads/pipeline/steps/composite");
          const newImageUrl = await saveFinal(finalBuffer, supabase, userId, ad_id);

          // Update ad record
          await supabase
            .from("generated_ads")
            .update({
              image_url: newImageUrl,
              copy_data: newCopy,
              pipeline_data: {
                ...pipelineData,
                edit_history: [
                  ...(pipelineData.edit_history || []),
                  { type: "text_edit", changes: { headline, subhead, cta }, timestamp: new Date().toISOString() },
                ],
              },
            })
            .eq("id", ad_id);

          return JSON.stringify({
            success: true,
            ad_id,
            image_url: newImageUrl,
            updated_copy: newCopy,
            display_markdown: `![Updated ad](${newImageUrl})`,
          });
        } catch (err) {
          console.error("[edit_ad_text] Error:", err.message);
          return JSON.stringify({ error: err.message || "Text edit failed" });
        }
      },
    }),

    edit_ad_image: tool({
      description:
        "Edit the visual content of a generated ad using natural language. Examples: 'remove the tree', 'make background warmer', 'add more lighting', 'change background to beach'. " +
        "Does NOT edit text — use edit_ad_text for that. Best for style/mood changes. For precise object selection, suggest the user open the ad in the editor. " +
        "Uses AI image-to-image editing. Strength controls how much changes: low (0.3-0.5) = subtle tweaks, high (0.7-0.9) = dramatic changes.",
      inputSchema: z.object({
        ad_id: z.string().describe("The generated ad ID to edit"),
        instruction: z.string().describe("Natural language edit instruction (e.g., 'make the background warmer', 'remove the plant')"),
        strength: z.number().min(0.1).max(1.0).default(0.75).describe("Edit strength: 0.3-0.5 for subtle, 0.7-0.9 for dramatic"),
      }),
      execute: async ({ ad_id, instruction, strength }) => {
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Load ad
          const { data: ad, error: fetchError } = await supabase
            .from("generated_ads")
            .select("id, image_url, pipeline_data")
            .eq("id", ad_id)
            .eq("user_id", userId)
            .single();

          if (fetchError || !ad) {
            return JSON.stringify({ error: "Ad not found or access denied" });
          }

          if (!ad.image_url) {
            return JSON.stringify({ error: "This ad has no image to edit" });
          }

          // Build enhanced prompt with brand context
          let enhancedPrompt = instruction;
          if (brandKit?.colors?.length > 0) {
            const primaryHex = brandKit.colors[0]?.hex;
            if (primaryHex) enhancedPrompt += `, maintaining brand colors (${primaryHex})`;
          }
          enhancedPrompt += ", high quality, professional, cohesive lighting";

          // Call Fal AI edit
          const result = await editImage({
            imageUrl: ad.image_url,
            prompt: enhancedPrompt,
            strength,
          });

          const newImageUrl = result.image?.url;
          if (!newImageUrl) {
            return JSON.stringify({ error: "Image editing returned no result" });
          }

          // Download edited image and save to Supabase storage
          const imgResponse = await fetch(newImageUrl);
          const imgBuffer = Buffer.from(await imgResponse.arrayBuffer());

          const { saveComposite: saveFinal } = await import("@/lib/ads/pipeline/steps/composite");
          const savedUrl = await saveFinal(imgBuffer, supabase, userId, ad_id);

          // Update ad record
          const pipelineData = ad.pipeline_data || {};
          await supabase
            .from("generated_ads")
            .update({
              image_url: savedUrl || newImageUrl,
              pipeline_data: {
                ...pipelineData,
                edit_history: [
                  ...(pipelineData.edit_history || []),
                  { type: "image_edit", instruction, strength, timestamp: new Date().toISOString() },
                ],
              },
            })
            .eq("id", ad_id);

          return JSON.stringify({
            success: true,
            ad_id,
            image_url: savedUrl || newImageUrl,
            instruction,
            strength,
            display_markdown: `![Edited ad](${savedUrl || newImageUrl})`,
          });
        } catch (err) {
          console.error("[edit_ad_image] Error:", err.message);
          return JSON.stringify({ error: err.message || "Image edit failed" });
        }
      },
    }),

    // ── Performance analysis tool ────────────────────────────────────

    // ── V2 Clean Creative Pipeline ─────────────────────────────────────

    generate_clean_ad: tool({
      description:
        "Generate clean, professional ad creatives using the template-first pipeline (v2). " +
        "This produces agency-quality ads with real product photos, clean backgrounds (solid colors, gradients, or surfaces), and template-driven layouts. " +
        "NO AI-generated backgrounds or decorative elements — just clean, on-brand ads like a good freelancer would make in Figma. " +
        "IMPORTANT: Do NOT call until the user has specified which product to feature. Ask them first — they can use @ to reference a product image. " +
        "Use this tool instead of generate_creative_test for higher quality, more consistent results. " +
        "For product_image_url: pass the source_url of the product asset from the brand kit. If the user references a product by name, find the matching asset URL in the brand kit context.",
      inputSchema: z.object({
        product_image_url: z.string().optional().describe("Direct URL of the product image. If not available, provide product_name instead."),
        product_name: z.string().optional().describe("Product name or filename — will be matched against brand kit assets to find the image URL."),
        angles: z.array(z.enum(["benefit", "promo", "social_proof", "curiosity", "lifestyle", "comparison", "authority", "stat_driven"]))
          .default(["benefit", "social_proof"])
          .describe("Strategic angles to test. Pick 2-3 based on the user's goal."),
        format: z.enum(["square", "portrait", "landscape", "story"]).default("square").describe("Ad format"),
        num_per_angle: z.number().min(1).max(3).default(1).describe("Number of variations per angle"),
        product_description: z.string().optional().describe("Brief description of the product (helps AI write better copy)"),
      }),
      execute: async ({ product_image_url, product_name, angles, format, num_per_angle, product_description }) => {
        if (!brandKit) return JSON.stringify({ error: "Brand kit not set up. Please complete your brand profile first." });
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Resolve product image URL from name if not directly provided
          let resolvedImageUrl = product_image_url;
          if (!resolvedImageUrl && product_name && brandKit.assets?.length) {
            const needle = product_name.toLowerCase();
            const match = brandKit.assets.find((a) => {
              const name = (a.file_name || "").toLowerCase();
              const desc = (a.description || "").toLowerCase();
              return (
                name.includes(needle) ||
                desc.includes(needle) ||
                needle.includes(name.replace(/\.[^.]+$/, ""))
              );
            });
            resolvedImageUrl = match?.source_url || match?.file_url;
          }

          if (!resolvedImageUrl) {
            return JSON.stringify({ error: "Could not find a product image. Please reference a specific product using @ or provide the image URL." });
          }

          const result = await generateCreatives(
            {
              brandingId: brandKit.id,
              productImageUrl: resolvedImageUrl,
              logoUrl: brandKit.logo_url,
              angles,
              numPerAngle: num_per_angle,
              format,
              productDescription: product_description,
            },
            supabase,
            userId
          );

          // Build display markdown
          const imageMarkdown = result.creatives
            .map((c, i) => {
              const angleName = ANGLE_TYPES[c.metadata?.angle]?.name || c.metadata?.angle || "Ad";
              return `**#${i + 1} — ${angleName}** (${c.metadata?.templateId})\n![${angleName}](${c.imageUrl})`;
            })
            .join("\n\n");

          return JSON.stringify({
            type: "v2_creative_batch",
            success_count: result.creatives.length,
            error_count: result.errors.length,
            creatives: result.creatives.map((c) => ({
              id: c.id,
              image_url: c.imageUrl,
              angle: c.metadata?.angle,
              angle_name: ANGLE_TYPES[c.metadata?.angle]?.name,
              template: c.metadata?.templateId,
              bg_class: c.metadata?.bgClass,
              quality_score: c.metadata?.qualityScore,
            })),
            errors: result.errors.length > 0 ? result.errors : undefined,
            display_markdown: imageMarkdown,
          });
        } catch (err) {
          console.error("[generate_clean_ad] Error:", err.message);
          return JSON.stringify({ error: err.message || "V2 creative generation failed" });
        }
      },
    }),

    analyze_ad_performance: tool({
      description:
        "Analyze performance of active Meta ad campaigns. Pulls metrics (impressions, clicks, CTR, CPC, conversions, ROAS) and identifies winners/losers. " +
        "IMPORTANT: Enforces minimum data thresholds before making recommendations — needs 500+ impressions and 48+ hours of data per ad. " +
        "Call when the user asks 'how are my ads doing?', 'any winners?', or 'should I pause anything?'. " +
        "Always end with a specific next-action recommendation.",
      inputSchema: z.object({
        campaign_id: z.string().optional().describe("Specific Meta campaign ID to analyze. Omit to analyze all active campaigns."),
        date_range: z.enum(["last_7d", "last_14d", "last_30d"]).default("last_7d").describe("Date range for analysis"),
      }),
      execute: async ({ campaign_id, date_range }) => {
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Get user's Meta integration
          const { getMetaIntegration } = await import("@/lib/utils/getMetaIntegration");
          const integration = await getMetaIntegration(supabase, userId);

          if (!integration) {
            return JSON.stringify({ error: "No Meta account connected. Please connect your Meta ad account first." });
          }

          // Fetch insights
          const { getAccountInsights, getCampaignInsightsByAd } = await import("@/services/meta");
          const accessToken = integration.access_token;
          const adAccountId = integration.ad_account_id;

          if (!adAccountId) {
            return JSON.stringify({ error: "No ad account selected. Please select an ad account in settings." });
          }

          // Date preset mapping
          const datePresetMap = {
            last_7d: "last_7d",
            last_14d: "last_14d",
            last_30d: "last_30d",
          };

          let insights;
          if (campaign_id) {
            insights = await getCampaignInsightsByAd(accessToken, campaign_id, {
              datePreset: datePresetMap[date_range],
            });
          } else {
            insights = await getAccountInsights(accessToken, adAccountId, {
              datePreset: datePresetMap[date_range],
              level: "ad",
            });
          }

          if (!insights || insights.length === 0) {
            return JSON.stringify({
              type: "performance_report",
              status: "no_data",
              message: "No performance data found for the selected period. Make sure your campaigns are active and have been running for at least 24 hours.",
            });
          }

          // Apply minimum data thresholds
          const MIN_IMPRESSIONS = 500;
          const MIN_CLICKS = 20;
          const MIN_HOURS = 48;

          const adsWithEnoughData = insights.filter((ad) => {
            const impressions = parseInt(ad.impressions || "0");
            return impressions >= MIN_IMPRESSIONS;
          });

          const hasEnoughData = adsWithEnoughData.length >= 2;

          return JSON.stringify({
            type: "performance_report",
            date_range,
            campaign_id: campaign_id || "all",
            total_ads: insights.length,
            ads_with_sufficient_data: adsWithEnoughData.length,
            has_enough_data_for_recommendations: hasEnoughData,
            insights: insights.slice(0, 20), // Cap at 20 ads
            thresholds: {
              min_impressions: MIN_IMPRESSIONS,
              min_clicks: MIN_CLICKS,
              min_hours: MIN_HOURS,
              note: hasEnoughData
                ? "Sufficient data for recommendations"
                : `Need ${MIN_IMPRESSIONS}+ impressions per ad and ${MIN_HOURS}+ hours of runtime before declaring winners. ${adsWithEnoughData.length} of ${insights.length} ads meet the threshold.`,
            },
          });
        } catch (err) {
          console.error("[analyze_ad_performance] Error:", err.message);
          return JSON.stringify({ error: err.message || "Performance analysis failed" });
        }
      },
    }),
  };
}

/** Backward-compat: default tools with auto image model */
export const blotCampaignTools = buildBlotTools(null);

/**
 * Build pending_action from a Vercel AI SDK tool call.
 * @param {Object} toolCall - { toolName, args }
 * @returns {{ action: string, payload: Object, reason: string } | null}
 */
export function buildPendingActionFromToolCall(toolCall) {
  if (!toolCall) return null;

  const name = toolCall.toolName;
  const args = toolCall.input || toolCall.args || {};

  const actionMap = {
    propose_create_campaign: "create_campaign",
    propose_duplicate_campaign: "duplicate_campaign",
    propose_update_campaign: "update_campaign",
    propose_push_campaign: "push_campaign",
  };
  const action = actionMap[name];
  if (!action) return null;

  const reason = args.reason || "User approved.";
  let payload = {};

  if (action === "create_campaign") {
    payload = {
      adAccountId: args.adAccountId,
      name: args.name,
      objective: args.objective,
      dailyBudget: args.dailyBudget,
      lifetimeBudget: args.lifetimeBudget,
    };
  } else if (action === "duplicate_campaign") {
    payload = {
      sourceCampaignId: args.sourceCampaignId,
      deepCopy: args.deepCopy === true ? true : undefined,
      renamePrefix: args.renamePrefix,
      renameSuffix: args.renameSuffix,
    };
  } else if (action === "update_campaign") {
    payload = { campaignId: args.campaignId, updates: args.updates ?? {} };
  } else if (action === "push_campaign") {
    payload = { campaignId: args.campaignId };
  }

  return { action, payload, reason };
}
