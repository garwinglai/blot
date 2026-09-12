/**
 * build_campaign — the unified "build it all" tool (BLOT-ADAPTIVE-CAMPAIGN-BUILD.md §3.3).
 *
 * The single yes. After Blot has gathered everything in one conversation — product,
 * budget, audience, the agreed angles, and which ads use the user's own creatives —
 * the user says "build it," and Blot calls this ONCE. It composes the three things
 * that already exist, in order:
 *   1. Emit the plan brief (runCampaignPlanEmit — the production plan pipeline).
 *   2. Seed the creative boxes from the agreed angles (seedCreativesFromAngles).
 *   3. Mark the cohort as pending generation, for runGeneration to own and build.
 *
 * The plan card renders immediately (brief done); the creatives fill in the tab as
 * each lands. Nothing here authors strategy — the angles and copy are the LLM's,
 * the budget/CPA math is the plan engine's. This tool is the courier that runs the
 * pipeline the user just approved.
 *
 * This is the ONLY way a campaign gets built. There is no separate plan-only tool
 * and no creative-phase conversation behind a "Build the ads" button.
 */

import { tool } from "ai";
import { z } from "zod";
import { runCampaignPlanEmit, campaignPlanInputSchema } from "./proposeCampaignPlan";
import { buildDestinationCheckNote } from "@/lib/ads/plan/checkPlanDestination";
import { distributeAdsAcrossAngles } from "./generateCreativeSet";
import { angleProposalSchema, assetMappingSchema } from "@/lib/ai/agents/blot/creativePhase/tools/proposeCreativePlan";
import { seedCreativesFromAngles, applyAssetMapping, applyApprovedScenes } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { readApprovedScenes, unapprovedAdIndexes } from "@/lib/ads/creative/approvedScenes";
import { loadDraft, writeDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import {
  PHASE_STATUSES, HARD_GAP_IDS, closeHardGap, defaultHardGaps,
} from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { resolveAssetMedia, resolveAssetIdAliases } from "@/services/assets/resolveAssetUrls";
import { collectReferenceImageUrls } from "@/lib/ai/shared/referenceImages";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";
import { ownerWords, ownerReallySaid } from "./ownerQuote";
import { offerMatchesAngle } from "@/lib/ads/plan/offerMatchesAngle";
import { recordBuiltPlan } from "@/lib/ads/strategy/recordBuiltPlan";
import { adLabelList } from "@/lib/ads/creative/adNumbering";

export function createBuildCampaignTool(context) {
  const { supabase, userId } = context;

  return tool({
    description:
      "Build the ENTIRE campaign — plan brief AND every creative — in one go. Call this ONCE, only after the user has explicitly said yes to the plan you summarized (product, budget, audience, the angles, and which ads use their own images). It emits the plan brief, seeds the ad boxes from your angles, and generates every creative automatically — the plan card appears and the ads fill in as they build. Same budget honesty rule as propose_plan_document: never call with budget_origin 'blot_inferred'. Pass the campaign shape plus the angles you and the user aligned on (each grounded in a real anchor, each owning a DISTINCT buyer reason). Keep your reply this turn brief — the plan and creatives are building.",
    inputSchema: campaignPlanInputSchema.extend({
      angles: z.array(angleProposalSchema).min(1).max(8)
        .describe("The creative angles to test, agreed with the user. Each = a distinct buyer reason + grounded anchor. You don't need the per-angle ad split — the plan's ad count is distributed across them automatically."),
      rationale: z.string().min(20)
        .describe("Why this angle set — what anchors, learnings, and constraints drove it."),
      buyer_reason_map: z.string().min(40)
        .describe("The audience's real purchase drivers + top objections, then one line mapping each angle to the DISTINCT driver/objection it owns. Proves no two angles share a reason."),
      asset_mapping: z.array(assetMappingSchema).optional()
        .describe("Optional. Map specific ads to the images the user shared. Two pools, set by `source` — and `source` is about WHERE the image lives, never what the user called it: \"library\" for anything with an [asset <id>] (use source \"library\" even when they say \"reference that ad\"), and \"reference\" ONLY for ads dragged in from the Research panel, which carry NO [asset <id>] on purpose, so pass source: \"reference\" with asset_id: null and the server resolves the image. Each entry sets HOW to use it via `use`: drop_in (their finished ad, run exactly), replicate (keep a reference ad's exact layout, swap in the product and words), like_this (recreate its look, restaging the scene), or seed (generate from it as the product base). Only for images the USER shared. If the user pointed at a reference ad and you leave it out of this array, their reference is ignored and that ad builds from scratch."),
    }),
    execute: async (args) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      // ── 0. THE PICTURE GATE (issue #8) ──
      //
      // Every ad's shot must be approved by the owner before a single credit is
      // spent. This runs FIRST, before runCampaignPlanEmit, on purpose: bouncing
      // after the emit would leave a `campaign_plans` row with no cohort behind it,
      // which is the orphan-draft bug this repo already had to fix once.
      //
      // ⚠️ Approval is keyed to ad_index ALONE — no angle is passed. It used to be
      // hash-checked against the angle, which bounced builds whenever the model
      // paraphrased its own angle text between turns (it retypes them every call, so
      // it paraphrases constantly). That sent Blot back to re-draft shots the owner
      // had already approved, forever. See the header of approvedScenes.js.
      const { angles: inputAngles, rationale, buyer_reason_map, asset_mapping, ...planArgs } = args;

      const plannedAdCount = Math.max(Number(planArgs.ad_count) || 0, inputAngles.length);
      const approvedScenes = readApprovedScenes(context.conversation);
      const adsNeedingScenes = Array.from({ length: plannedAdCount }, (_, i) => ({ ad_index: i }));
      const liveApprovals = approvedScenes.filter((s) => s.approved_at);
      const unapproved = unapprovedAdIndexes(liveApprovals, adsNeedingScenes);
      if (unapproved.length > 0) {
        const draftedNotApproved = unapproved.filter(
          (i) => approvedScenes.some((s) => s.ad_index === i && !s.approved_at),
        );
        return JSON.stringify({
          error: "scenes_not_approved",
          // The KEY stays 0-based — this is what goes back into a tool call.
          unapproved_ad_indexes: unapproved,
          // ...and the LABEL is what Blot repeats to the user. Both, deliberately:
          // handing back only the index is how "Ad 0" reached a live owner in the
          // same conversation where Blot had been calling that ad "Ad 1".
          unapproved_ads_say: adLabelList(unapproved),
          say_to_user:
            "Do NOT build yet. Every ad's picture has to be agreed with the user before "
            + `anything renders, and ${adLabelList(unapproved)} ${unapproved.length === 1 ? "is" : "are"} not approved. `
            + (draftedNotApproved.length
              // Already drafted and shown — the missing step is the owner's go, NOT a
              // re-draft. Saying "call propose_ad_scenes" here is what sent Blot round
              // the loop redrawing shots the owner was in the middle of reading.
              ? `${adLabelList(draftedNotApproved)} ${draftedNotApproved.length === 1 ? "is" : "are"} already drafted and ${draftedNotApproved.length === 1 ? "was" : "were"} shown to the user. `
                + "Do NOT re-draft them. If the user has said go, call confirm_ad_scenes; "
                + "if they have not been asked yet, ask them now. "
              : "Call propose_ad_scenes, put the shots to the user in chat, and call "
                + "confirm_ad_scenes once they say go. ")
            + "Then call build_campaign again.",
        });
      }

      // Normalize + backstop the asset mapping up front, so BOTH the ad-count
      // floor and the bind use the corrected set. LLM adherence on shared videos
      // is unreliable — it sometimes maps a video with the wrong id, sometimes
      // omits it — so make binding DETERMINISTIC here instead of trusting the model:
      //   (a) Ids: the LLM sometimes passes a #mention filename instead of the
      //       asset UUID (videos especially — they carry no [asset <id>] annotation
      //       to copy). Resolve those, else the box generates over the asset.
      //   (b) Missing videos: a video can't be generated, so a shared one must
      //       ALWAYS run as-is. Force-bind any the mapping missed as drop_in
      //       (no ad_index → applyAssetMapping's rescue lands it on an open box).
      const sharedVideoIds = (context.sharedImages || [])
        .filter((i) => i?.asset_id && (i.is_video || i.image_kind === "video"))
        .map((i) => i.asset_id);
      //   (c) Reference ads: an ad dragged in from the Research panel has NO
      //       `assets` row on purpose (it must never enter the user's library),
      //       so the model has no id to name and marks the entry
      //       source:"reference" instead. Resolve those to real urls here, from
      //       the conversation's flagged reference set — the SAME collector the
      //       chat replicate_ad path uses, so both agree on what a reference is.
      //       Entries are served in mapping order; with a single reference in
      //       play (the common case) every entry gets it.
      const referenceUrls = collectReferenceImageUrls({
        history: context.history,
        referenceImageUrls: context.referenceImageUrls,
      });
      //   (d) AN ENTRY THAT NAMES NO RESOLVABLE IMAGE. This is the one that keeps
      //       biting, and `source` is a red herring — what matters is only whether
      //       the entry can be turned into pixels.
      //
      //       Twice-observed, both from real dogfood builds where the user said
      //       "copy this ad" about a #-mentioned LIBRARY image and got an ad built
      //       from scratch:
      //         · `source:"reference", asset_id:null` — the Research lookup found
      //           nothing (there was no Research drag), so the entry was deleted.
      //         · `source:"library", asset_id:null` — the model took `source` from
      //           one prompt rule and `asset_id:null` from another, and the entry
      //           fell through untouched to applyAssetMapping, which filters on
      //           `asset_id || url` and dropped it SILENTLY, with no note at all.
      //
      //       So recovery is source-agnostic and runs LAST, after every resolver
      //       has had its turn: whatever the entry claims to be, if it points at no
      //       image we degrade through the images we could plausibly have meant —
      //       the id it named, then the single shared image in scope — and only give
      //       up when there is genuinely nothing or a real ambiguity.
      //
      //       ⚠️ Do NOT "fix" this by demanding the model try harder to pass an id.
      //       Making the model retype an opaque UUID is the same failure class this
      //       codebase already removed twice by resolving server-side instead
      //       (resolveCreativeSeedImages, collectReferenceImageUrls). The id is a
      //       HINT; what the user shared is the fact.
      const sharedImageIds = (context.sharedImages || [])
        .filter((i) => i?.asset_id && !i.is_video && i.image_kind !== "video")
        .map((i) => i.asset_id);
      let refCursor = 0;
      const unresolvedAdIndexes = [];
      let recoveredReferences = 0;
      const aliasMap = await resolveAssetIdAliases(supabase, userId, (asset_mapping || []).map((m) => m?.asset_id));

      // ⚠️ WHICH IMAGES ARE STILL UNSPOKEN FOR — not how many exist.
      //
      // The recovery below used to fire only when the user had shared exactly ONE
      // image, which is the case it was written from. Live 2026-08-14 they shared
      // two, so it could not run at all — even though the other entry had already
      // pinned one of them, leaving exactly one candidate and no ambiguity
      // whatsoever. Counting the UNCLAIMED set instead is what makes that case
      // recoverable, and it stays honest when there really is a choice to make.
      const claimedIds = new Set(
        (asset_mapping || []).map((m) => (m?.asset_id ? aliasMap[m.asset_id] : null)).filter(Boolean),
      );
      const recoveryQueue = sharedImageIds.filter((id) => !claimedIds.has(id));

      const effectiveMapping = (asset_mapping || []).map((m) => {
        // ⚠️⚠️ `source` IS RESOLVED HERE, IT IS NOT TAKEN FROM THE MODEL.
        //
        // source has exactly one meaning — WHERE the image lives — and the model
        // keeps setting it from what the USER CALLED the image. planningBlocks spells
        // this out at length ("people call any ad they want imitated a reference, and
        // that word must never move the source") and the prose did not hold. Live
        // 2026-08-14 the user wrote "reference this ad here: #Screenshot…" about a
        // library image with a perfectly good [asset <id>]; the model sent
        // {source: "reference", asset_id: null}; the Research lookup found nothing
        // because nothing had been dragged in from Research; the entry was deleted,
        // and that ad was invented from scratch.
        //
        // An id that resolves to a real row IS a library image, whatever the entry
        // claims about itself. Reading the id FIRST makes the misclassification
        // unrepresentable instead of merely discouraged.
        //
        // ⚠️ THE ALIAS MAP IS AUTHORITATIVE — no `|| m.asset_id` fallback. That
        // fallback made `byId` truthy for ANY uuid-shaped string, so an id
        // belonging to no row sailed past both the recovery below and the
        // unresolved check, and the box built from scratch in silence.
        // resolveAssetIdAliases returns an id only when a row exists, so a miss
        // here is a real miss and must be allowed to fall through.
        const byId = m?.asset_id ? aliasMap[m.asset_id] || null : null;
        if (byId) return { ...m, source: "library", asset_id: byId };
        // No usable id. A Research-panel reference legitimately has none — it never
        // enters the user's library — so resolve it from the conversation's flagged
        // set. Fall back to the first reference when the model mapped more entries
        // than the user shared: "copy that ad" for two ads is a real ask.
        if (m?.source === "reference") {
          const url = referenceUrls[refCursor] || referenceUrls[0] || null;
          refCursor += 1;
          if (url) return { ...m, asset_id: null, url };
        }
        // Nothing resolvable. Recover before giving up — the `use` the user asked
        // for (replicate / like_this / drop_in) is the load-bearing part and it
        // survives the recovery. ONLY when a single candidate is left, though:
        // picking one of several unclaimed images is a guess, and a guess about
        // which of the user's ads to copy is exactly what the stop below is for.
        const recovered = recoveryQueue.length === 1 ? recoveryQueue.shift() : null;
        if (recovered) {
          recoveredReferences += 1;
          return { ...m, source: "library", asset_id: recovered, url: null };
        }
        unresolvedAdIndexes.push(Number.isInteger(m?.ad_index) ? m.ad_index : null);
        return null;
      }).filter(Boolean);
      const unresolvedReferences = unresolvedAdIndexes.length;

      // ⚠️⚠️ AN UNRESOLVED REFERENCE IS A STOP, NOT A FOOTNOTE.
      //
      // This used to build the entire campaign and append a note saying some ad had
      // been generated from scratch instead of from the image the user pointed at.
      // Live 2026-08-14 that is exactly what happened, and the note is word for word
      // what Blot told the owner — after three ads had been generated, a plan row
      // written, and the wrong picture put in front of them. Asking which image they
      // meant costs one line of chat. Not asking cost a build, and handed back an ad
      // nobody asked for.
      //
      // Bails BEFORE runCampaignPlanEmit, for the same reason the scenes gate above
      // does: bouncing after the emit leaves a campaign_plans row with no cohort
      // behind it, which is the orphan-draft bug this repo already had to fix once.
      if (unresolvedReferences > 0) {
        const named = unresolvedAdIndexes.filter((i) => Number.isInteger(i));
        return JSON.stringify({
          error: "reference_not_resolved",
          unresolved_ad_indexes: named,
          shared_images_in_scope: (context.sharedImages || [])
            .filter((i) => i?.asset_id)
            .map((i) => ({ asset_id: i.asset_id, what_it_is: i.depicts || null })),
          say_to_user:
            "Do NOT build, and do NOT say anything was built. "
            + (named.length
              ? `Ad(s) ${named.join(", ")} were meant to use an image the user shared, but the mapping named no image I could resolve. `
              : "An ad was meant to use an image the user shared, but the mapping named no image I could resolve. ")
            + "Ask the user which of the images listed above belongs to that ad and "
            + "have them mention it again. Then call build_campaign with the exact "
            + "[asset <id>] from [SHARED IMAGES] on that entry, and source: \"library\". "
            + "Do NOT guess and do NOT build without it — an ad invented from scratch "
            + "in place of the one they pointed at is the failure this check exists "
            + "to stop.",
        });
      }

      // ⚠️ DROP-IN IS A CLAIM ABOUT THE IMAGE, AND WE ALREADY KNOW IF IT IS TRUE.
      //
      // `drop_in` publishes the file to Meta exactly as it is, generating nothing.
      // That is only ever right for an image that IS a finished ad, and the vision
      // pass has already judged that: ad_ready is set on every shared image, and
      // its prompt is explicit that a product shot or a lifestyle photo is not
      // ad-ready however good it looks.
      //
      // Dogfooded 2026-08-13 on a live account: a screenshot the owner shared as a
      // REFERENCE was bound drop_in and became one of two live ads, unclassified
      // (asset_category null, description null) and never intended to run. Nothing
      // checked, because the model's word was the only input.
      //
      // So the model's `use` is a request, and this is the fact that answers it.
      // A drop_in on an image the vision pass did not call ad-ready degrades to
      // `replicate` — keep the layout the owner liked, but render THIS advertiser's
      // ad rather than shipping someone's raw screenshot. Reported, never silent.
      const adReadyIds = new Set(
        (context.sharedImages || []).filter((i) => i?.ad_ready === true && i.asset_id).map((i) => i.asset_id),
      );
      const demotedDropIns = [];
      for (const m of effectiveMapping) {
        // A url-only Research reference has no vision row to consult, and it is by
        // definition someone else's finished ad — the one thing drop_in must not be.
        if (m.use !== "drop_in") continue;
        // A clip is always drop_in — no image model recreates a video — so it is
        // exempt regardless of what the vision pass said about it.
        if (m.asset_id && sharedVideoIds.includes(m.asset_id)) continue;
        if (m.asset_id && adReadyIds.has(m.asset_id)) continue;
        demotedDropIns.push(m.asset_id || m.url);
        m.use = "replicate";
      }

      // ⚠️⚠️ THE MIRROR OF THE GUARD ABOVE, AND THE HALF THAT WAS MISSING.
      //
      // That one stops a raw screenshot being published as an ad. This one stops
      // the opposite and more insulting failure: the owner hands over an ad they
      // already finished, asks for it to run untouched, and we regenerate it.
      //
      // Dogfooded 2026-08-17 on a brief with no ambiguity left in it — "Do not
      // generate a new image for it, do not recreate it, just use those exact
      // pixels". Blot read it correctly and said so: "Ad 1 ... Image runs
      // pixel-for-pixel unchanged." Then it sent use:"replicate", spent a
      // generation, and produced an image bearing no resemblance to their file.
      // The drop_in machinery was fine the whole time. It was simply not called,
      // and nothing anywhere compared the promise to the request.
      //
      // Prose could not fix this — the guidance already said it plainly, and the
      // word "exactly" reads as BOTH "don't touch my image" and "copy this
      // layout". So the direction that destroys the owner's work now needs
      // evidence, in the same currency proposeAdScenes already uses for its own
      // overrides: words they really typed.
      //
      // ⚠️⚠️ KNOW EXACTLY HOW FAR THIS GOES — IT IS A BACKSTOP, NOT THE FIX.
      //
      // It proves the owner TYPED those words. It cannot prove they typed them
      // ABOUT THIS IMAGE, and a multi-ad brief is full of real sentences that
      // authorize nothing here: "Run ad 1 as-is, generate ad 2 fresh" contains a
      // genuine, verbatim request to generate. Live on 2026-08-17 this gate was
      // deployed and a finished ad was regenerated anyway, two images made for a
      // two-ad campaign, on a brief that said "do not recreate it".
      //
      // So this catches an INVENTED justification — the failure proposeAdScenes was
      // built for, where the model writes the owner's words for them. It does not
      // catch a real-but-irrelevant one. Judging relevance is a judgment call and
      // belongs to an LLM read (facts → LLM → guardrail), which was weighed and
      // deliberately not built: the wording fix in buildSimplePrompt is what
      // actually holds today, and every pass here is logged so a recurrence
      // surfaces. Do not read this gate as a guarantee, and do not let a future
      // change lean on it as one.
      //
      // Returns rather than auto-correcting. Both wrong guesses are destructive —
      // regenerating loses their ad, force-dropping-in loses the new one they
      // wanted — so the model is sent back to pick, inside the same turn. The
      // owner sees Blot get it right, not a refusal.
      //
      // ⚠️ AND IT FAILS OPEN WITH NO HISTORY, matching ownerQuote's contract. With
      // nothing the owner typed to check against, this cannot tell an unauthorized
      // regeneration from a legitimate one, and a check that cannot run must not
      // refuse every build. On a real turn the brief itself is history.
      const saidByOwner = ownerWords(context.history);
      const unauthorizedRegen = [];
      for (const m of saidByOwner ? effectiveMapping : []) {
        if (m.use === "drop_in") continue;
        if (!m.asset_id || !adReadyIds.has(m.asset_id)) continue;
        if (m.asset_id && sharedVideoIds.includes(m.asset_id)) continue;
        if (ownerReallySaid(saidByOwner, m.owner_said)) {
          // ⚠️ AUDIT THE PASSES, NOT JUST THE BLOCKS. This gate can be satisfied by
          // a quote, and a quote is only as good as its relevance: the check proves
          // the owner typed those words, not that they typed them ABOUT this image.
          // A brief that says "run ad 1 as-is, generate ad 2 fresh" contains real
          // sentences pointing both ways. So every pass records what bought it,
          // which is the only way anyone finds out that a quote was doing work it
          // should not have been.
          console.warn(
            `[buildCampaign] finished ad ${m.asset_id} regenerated as "${m.use}" on the owner's words: `
            + `"${String(m.owner_said).slice(0, 120)}"`,
          );
          continue;
        }
        unauthorizedRegen.push({
          asset_id: m.asset_id,
          use_requested: m.use,
          quoted: typeof m.owner_said === "string" && m.owner_said.trim() ? m.owner_said : null,
        });
      }
      if (unauthorizedRegen.length > 0) {
        return JSON.stringify({
          error: "A finished ad the owner shared is set to be regenerated instead of run.",
          finished_ads_being_regenerated: unauthorizedRegen,
          fix:
            "Each of these is an ad the owner already made. Running it costs nothing and is "
            + "what they have; generating over it spends their money and hands back something "
            + "else. Set use: \"drop_in\" and write the copy around their image. "
            + "If they genuinely DID ask for a new image from it, put their exact words in "
            + "`owner_said` on that entry and call again — it is checked against their real "
            + "messages, so paraphrase, your own wording, and anything you said yourself will "
            + "all fail. If they never asked, they have not asked: use drop_in.",
          note_on_the_word_exactly:
            "\"Run it exactly as-is\" is drop_in. \"Copy it exactly\" is replicate. The word "
            + "\"exactly\" appears in both and never decides it — whether they want a NEW "
            + "picture at all is what decides it.",
          say_nothing_about_these:
            "Do NOT tell the owner anything was built or that their image is running — nothing "
            + "has been. Fix the mapping and call build_campaign again.",
        });
      }
      // Counts every entry that binds an image, keyed by whatever identifies it.
      // Reference entries carry `asset_id: null` by design, so keying on asset_id
      // alone left them out — and this set is what floors the plan's ad count, so a
      // reference-only mapping asked for zero guaranteed boxes.
      const mappedSet = new Set(
        effectiveMapping.map((m) => m?.asset_id || m?.url).filter(Boolean),
      );
      for (const vid of sharedVideoIds) {
        if (!mappedSet.has(vid)) {
          effectiveMapping.push({ asset_id: vid, use: "drop_in" });
          mappedSet.add(vid);
        }
      }

      // Ads the user PROVIDED a creative for are non-negotiable — count the
      // distinct assets (by asset_id, NOT the guessed ad_index) and pass it as the
      // plan's ad-count FLOOR so there's always a box for every asset the user
      // handed us (now including any force-bound video). applyAssetMapping's rescue
      // guarantees each lands on one.
      const providedCreativeCount = mappedSet.size;
      // A test of N distinct angles needs at least N ads — you can't test more
      // angles than ads, and distributeAdsAcrossAngles would otherwise silently
      // drop the angles that land on 0 (the "Blot proposed 2, plan built 1" bug).
      // Blot's angle set IS its decision, so floor its ad_count at the angle count
      // (it can still choose MORE for variants). The budget's clean-read ceiling is
      // a reference Blot already reasoned over — never a cap that erases an angle.
      const decidedAdCount = Math.max(Number(planArgs.ad_count) || 0, inputAngles.length);
      const emitStr = await runCampaignPlanEmit({
        args: { ...planArgs, ad_count: decidedAdCount, provided_creative_count: providedCreativeCount },
        context,
      });
      let emitted;
      try {
        emitted = JSON.parse(emitStr);
      } catch {
        return emitStr;
      }
      // A draft already existed for this conversation (a duplicate/retry build).
      // Two cases, told apart by whether the earlier build actually produced a
      // creative cohort:
      //   1. It fully built (cohort has creatives) — surface it unchanged. Do NOT
      //      re-seed, which would clobber the live cohort.
      //   2. It's a half-built ORPHAN — the first call persisted the plan row but
      //      died before seeding (no cohort). This is the real dogfood failure:
      //      the model called build_campaign twice, the first attempt threw after
      //      the plan insert, the retry hit the draft-exists guard, and the user
      //      got a plan with an empty creative tab. RESUME instead: fall through to
      //      seed + build on the SAME plan row so the ads actually fill in.
      if (emitted.already_existed && emitted.plan_id) {
        const existingCohort = await loadDraft(supabase, userId, emitted.plan_id).catch(() => null);
        const alreadyBuilt = (existingCohort?.creatives?.length || 0) > 0;
        if (alreadyBuilt) {
          return JSON.stringify({
            plan_id: emitted.plan_id,
            plan_data: emitted.plan_data,
            campaign_entity_id: emitted.campaign_entity_id,
            campaign_name: emitted.campaign_name,
            build_started: false,
            already_existed: true,
          });
        }
        // fall through: the seeding block below runs on emitted.plan_id/plan_data.
      }

      // Any emit bail (budget_not_confirmed, missing_economics, etc.) surfaces to
      // the LLM verbatim — no boxes seeded, no build kicked.
      if (emitted.error || !emitted.plan_id) return emitStr;

      const planId = emitted.plan_id;
      const planData = emitted.plan_data || {};
      const plan = { id: planId, plan_data: planData };
      const product = planData.product || null;

      // ── 1b. Instant Form leads: flag the form as needing completion ──
      // The plan runs Meta's in-ad form. Meta MANDATES a privacy policy URL to
      // create the form, so we don't prefill one — the user finishes it in the
      // Creatives tab's form editor (Destination → Edit): add the privacy
      // policy, tweak the questions, see a live preview. Surface that as the one
      // remaining step before launch.
      const isLeadsPlan = planData.objective === "OUTCOME_LEADS" || planData.objective === "LEADS";
      // The form is "done" once its spec has a privacy policy URL (Meta's one hard
      // requirement). The form itself is created at push, not now — so we check the
      // saved spec, not a form id.
      const leadFormSpec = getPlanLeadFormSpec(planData);
      const needsLeadForm = isLeadsPlan
        && getPlanLeadDestination(planData) === "INSTANT_FORM"
        && !(leadFormSpec && leadFormSpec.privacyPolicyUrl);
      // What Blot saw on the destination page, as a line for the reply. Read off the plan the
      // emit just stamped, so both build paths below report it — including the one where the
      // creative build fails and the plan is all the owner gets back.
      // Read off the SUBMITTED args, not planData — this is about what the model
      // classified, and the note has to name the angle the owner will recognise.
      // ⚠️ AN UNUSABLE PIN MUST FALL BACK TO CAMPAIGN-WIDE, NEVER TO NOTHING. A pin
      // pointing at an ad that does not exist (a 1-based number, an angle index on a
      // multi-ad angle) would match no ad, and the offer would silently vanish from
      // the whole campaign — a worse failure than the one pinning exists to fix, and
      // an invisible one. Out of range, it is dropped and the deal runs everywhere.
      if (planArgs?.offer && planArgs.offer.applies_to_ad_index != null) {
        const pin = planArgs.offer.applies_to_ad_index;
        const proposedAds = inputAngles.reduce((sum, a) => sum + (Number(a.ad_count_in_angle) || 1), 0);
        if (!Number.isInteger(pin) || pin < 0 || pin >= proposedAds) {
          console.warn(
            `[buildCampaign] offer pinned to ad ${pin}, which is not one of the ${proposedAds} ads `
            + "being built — running the offer campaign-wide instead",
          );
          planArgs.offer = { ...planArgs.offer, applies_to_ad_index: null };
        }
      }

      const offerAngleMatch = offerMatchesAngle(planArgs?.offer?.description, inputAngles);
      if (offerAngleMatch) {
        console.warn(
          `[buildCampaign] offer duplicates angle "${offerAngleMatch.label}" `
          + `(${Math.round(offerAngleMatch.overlap * 100)}% of its words) — every ad will argue it`,
        );
      }

      /**
       * ⚠️ THE BUILD IS THE RECORD, SO IT WRITES THE STRATEGY DOCUMENT TOO.
       *
       * Without this the offer exists in two places that never reconcile: a phrase on
       * the diagnosis, agreed in conversation, and a structured object in these args
       * carrying the margin impact break-even actually depends on. The conversational
       * one would keep claiming an offer with no economics long after the plan ran a
       * different one.
       *
       * Runs AFTER the pin fix above so the recorded offer is the one that will really
       * ship — a pin pointing at an ad that does not exist has already been dropped to
       * campaign-wide by this line.
       *
       * Best-effort: the plan is persisted and the creatives are seeded by now, so a
       * failed write costs the record, never the build the owner just paid for.
       */
      const strategyProductId = planArgs?.product_id || context.mentionScope?.activeProductId || null;
      let strategyNarrative = null;
      if (strategyProductId) {
        const recorded = await recordBuiltPlan({
          supabase, userId,
          conversationId: context.conversationId,
          conversation: context.conversation,
          productId: strategyProductId,
          offer: planArgs?.offer ?? null,
          planData,
        }).catch(() => null);
        strategyNarrative = recorded?.narrative || null;
      }

      /**
       * ## ⚠️ THE REASONING THE OWNER PAID FOR AND HAS NEVER READ
       *
       * `choice.bet` is the strategist's own plain-language thesis for why this campaign
       * is shaped the way it is. It is written on EVERY build and its only readers were
       * restrategizeDiff and restrategizeOnEdit — the owner has never seen a word of it.
       * The owner's note: "all this information that blot is thinking behind the scenes is
       * necessary to surface to the user... and the tradeoffs".
       *
       * ⚠️ LIFTED, NEVER REGENERATED. Asking a second model to explain the first one's
       * decision produces a different answer wearing the same face. Blot says the bet it
       * actually made, in the strategist's words, or says nothing.
       */
      const betNote = strategyNarrative?.bet
        ? "SAY THE BET IN ONE LINE, in your own voice, before anything else about the build: "
          + `"${strategyNarrative.bet}". This is the reasoning behind the whole campaign and the owner `
          + "has never been shown it. Do not pad it, do not restate the plan around it, and do not "
          + "invent a different one — say this, briefly, then let the brief carry the numbers."
        : null;
      const restraintNote = strategyNarrative?.restraints?.length
        ? "AND ONE LINE ON WHAT YOU DELIBERATELY DID NOT DO, from: "
          + strategyNarrative.restraints.map((r) => `not ${r.not_doing} (${r.reason})`).join("; ")
          + ". Naming the road not taken is what separates a recommendation from an order taken."
        : null;

      const landingPageNote = buildDestinationCheckNote(planData);

      const leadFormNote = needsLeadForm
        ? "This runs as a Meta Instant Form — leads fill it out inside the ad (name + email), no landing page. One step is left before launch: open the Creatives tab, click Edit on the form under Destination, and add your privacy policy link (Meta requires one). Mention that to the user."
        : null;

      // ── 2. Seed the boxes from the agreed angles (deterministic ad-count split) ──
      try {
        const { adCount } = getAdAndAngleCounts(planData);
        const llmSum = inputAngles.reduce((s, a) => s + (Number(a.ad_count_in_angle) || 0), 0);
        const planAdCount = adCount > 0 ? adCount : (llmSum > 0 ? llmSum : inputAngles.length);
        // Distribute the plan's ad count across the proposed angles. If the LLM
        // proposed MORE angles than the budget funds (it shouldn't — the prompt
        // sizes angles to capacity — but guard anyway), the extras get 0 ads and
        // wouldn't be built. Drop them so the seeded cohort, the confirmed counts,
        // and the returned angle_count all agree on what actually gets built.
        const angles = distributeAdsAcrossAngles(inputAngles, planAdCount)
          .filter((a) => (Number(a.ad_count_in_angle) || 0) > 0);
        const planLandingUrl = getPlanLandingUrl(planData) || null;

        // A video must NEVER ride the angle seed path: seedCreativesFromAngles
        // tags an angle-assigned asset ad_ready:false, which resolveBoxMode reads
        // as "seed" → the builder tries to feed a video into an IMAGE model (a
        // stuck box). Videos are force-bound as drop_in via effectiveMapping, the
        // single video binder — so strip them from every angle to avoid a second,
        // broken binding.
        const videoIdSet = new Set(sharedVideoIds);
        const anglesForSeed = angles.map((a) => ({
          ...a,
          provided_image_asset_ids: Array.isArray(a.provided_image_asset_ids)
            ? a.provided_image_asset_ids.filter((id) => !videoIdSet.has(id))
            : a.provided_image_asset_ids,
        }));

        // Bind the user's shared assets onto their boxes (drop-in / like-this /
        // seed) so BUILDING uses the real asset instead of generating over it.
        // applyAssetMapping honors the LLM's ad_index hint, else rescues the asset
        // onto an open box — it never silently drops a user creative. The mapping
        // was already normalized + video-backstopped up top (effectiveMapping).
        const mappedIds = effectiveMapping.map((m) => m?.asset_id).filter(Boolean);
        const mappedMedia = mappedIds.length
          ? await resolveAssetMedia(supabase, userId, mappedIds)
          : {};
        const videoAssetIds = Object.entries(mappedMedia)
          .filter(([, m]) => m?.isVideo)
          .map(([id]) => id);

        const { boxes: bound, placed, unplaceable, unbindable, duplicates } = applyAssetMapping(
          seedCreativesFromAngles({ angles: anglesForSeed, planLandingUrl }),
          effectiveMapping,
          videoAssetIds,
        );
        // THE APPROVED PICTURES (issue #8). They were agreed during planning, before
        // this plan row existed, so they parked on the conversation. Transfer them
        // onto the boxes now — from here the build renders approved text and never
        // art-directs on its own.
        const { boxes: seeded, applied: scenesApplied, missing: scenesMissing } =
          applyApprovedScenes(bound, readApprovedScenes(context.conversation));
        // Backstop to the step-0 gate. The preflight sized the check off the ad count
        // it could see BEFORE the emit; if the emitted plan produced more boxes than
        // that, some box has no approved picture and generating it would be exactly
        // the unreviewed render the gate exists to stop. Bail before the cohort is
        // written and before generating is flipped on: the plan row survives with no
        // cohort, which the already_existed + empty-cohort path resumes cleanly once
        // the missing shots are approved.
        if (scenesMissing.length > 0) {
          return JSON.stringify({
            error: "scenes_not_approved",
            plan_id: planId,
            unapproved_ad_indexes: scenesMissing,
            say_to_user:
              `The plan came out with more ads than approved pictures — ad(s) ${scenesMissing.join(", ")} `
              + "have no approved shot, so nothing was generated. Call propose_ad_scenes for "
              + "those, get the user's go with confirm_ad_scenes, then build again.",
          });
        }
        // `unplaceable` means more shared images than ad boxes — should not
        // happen now that ad_count is floored by the distinct-asset count, but
        // if it ever does, surface it to the user instead of losing their image.
        // Videos are no longer rejected here — they bind as drop-in video ads.
        let assetNote = null;
        if (Array.isArray(asset_mapping) && asset_mapping.length) {
          if (unplaceable.length > 0) {
            assetNote = `${unplaceable.length} of the images you shared couldn't be placed — the plan has fewer ads than images you gave me. I built with the rest; tell me if you want more ads so they all run.`;
          }
        }
        // A reference entry that resolved to nothing means the ad generated from
        // scratch instead of from the ad the user pointed at — the exact silent
        // failure this whole path exists to prevent. Say it out loud so Blot can
        // tell the user rather than presenting a different ad as what they asked for.
        // Belt to the recovery's braces. If an entry still reaches the binder
        // naming no image, the recovery above has a hole — say so rather than let
        // the box quietly build from scratch, which is the failure this whole path
        // exists to prevent.
        const totalUnresolved = unresolvedReferences + (unbindable || 0);
        const referenceNote = totalUnresolved > 0
          ? `${totalUnresolved} ad(s) were meant to use an image the user shared, but the mapping pointed at no image I could find — those ads were generated from scratch instead. Tell the user plainly which ad it was and ask them to re-share or re-mention the image.`
          // Recovered, not lost: the entry named no resolvable image, so it was bound
          // to the one the user actually shared. Worth stating because WHICH image
          // got used is a reviewable decision, and silently guessing right is still
          // guessing.
          : recoveredReferences > 0
            ? `${recoveredReferences} ad(s) are using the image the user shared this conversation, because the mapping named no id I could resolve. Say which image you used in one short line so they can correct you if it's the wrong one.`
            : null;
        // Fresh cohort for a fresh plan — start with an empty locked_state.
        await writeDraft(supabase, userId, planId, seeded, {});

        // Both hard gaps close at once: the unified flow confirmed counts AND
        // angles in the same yes. Go straight to generating.
        // All three gates closed at once: the unified flow confirmed counts AND
        // angles in the same yes, and step 0 above proved every picture is approved
        // (the build cannot reach this line otherwise).
        const hardGaps = closeHardGap(
          closeHardGap(
            closeHardGap(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED),
            HARD_GAP_IDS.ANGLES_CONFIRMED,
          ),
          HARD_GAP_IDS.SCENES_CONFIRMED,
        );
        await patchPhaseState(supabase, userId, planId, {
          proposed_plan: {
            ad_count: planAdCount,
            angles,
            asset_mapping: asset_mapping || [],
            rationale,
            gaps: [],
            budget_math_note: null,
          },
          confirmed_counts: { ad_count: planAdCount, angle_count: angles.length },
          hard_gaps: hardGaps,
          status: PHASE_STATUSES.GENERATING,
          // Clear any Stop from a previous run. Without this a build that was
          // canceled once leaves the flag set and every future build for this
          // plan cancels itself on its first box. Same for a stale lease or a
          // previous build's failed-attempt count.
          canceled_at: null,
          generation_lease: null,
          barren_attempts: 0,
          generation_progress: {
            total: seeded.length,
            completed: 0,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });

        // ── 3. The build is now OWNED, not fired and forgotten ──
        //
        // This used to run the whole fan-out here, in a detached
        // `Promise.resolve().then(...)` that nothing awaited and nothing kept
        // alive. It died with the chat response every time the browser
        // disconnected or the turn was cut short, stranding the draft on
        // `generating` with editing locked and no way back. Seeding the boxes and
        // flipping the status IS the durable handoff: the work to do is now a
        // fact in the database, and runGeneration picks it up inside a request
        // that stays open (kicked by the client, swept by cron if nobody looks).
        // See generationLease.js for why an owner is the fix and not a longer
        // timeout.

        return JSON.stringify({
          plan_id: planId,
          plan_data: planData,
          campaign_entity_id: emitted.campaign_entity_id,
          campaign_name: emitted.campaign_name,
          build_started: true,
          ad_count: planAdCount,
          angle_count: angles.length,
          ...(assetNote && { asset_note: assetNote }),
          ...(referenceNote && { reference_note: referenceNote }),
          // Never silent. The owner asked for their image to be published as-is
          // and it was not — they have to hear that from Blot, in one line, rather
          // than discover it by looking at an ad that isn't the file they shared.
          // One image cannot be two ads. The binder now refuses to spread it, and
          // WHICH ad it belongs on is the owner's call, not a guess.
          ...(duplicates?.length && {
            duplicate_image_note:
              `The same image was mapped to ${duplicates.length + 1} ads. It was bound to the first one only. `
              + "Tell the user one image cannot carry two ads, say which ad it went to, and ask what the other "
              + "ad should use — another image of theirs, or generated from the product.",
          }),
          ...(demotedDropIns.length && {
            drop_in_note:
              `${demotedDropIns.length} image(s) were going to be published exactly as shared, but they are not `
              + "finished ads — so those ads copy the image's layout with this business's own product and words "
              + "instead. Tell the user in one short line, and offer to run the original as-is if that is really "
              + "what they wanted.",
          }),
          ...(leadFormNote && { lead_form_note: leadFormNote }),
          ...(landingPageNote && { landing_page_note: landingPageNote }),
          // The reasoning the owner paid for and has never read. See betNote above.
          ...(betNote && { say_the_bet: betNote }),
          ...(restraintNote && { say_what_you_did_not_do: restraintNote }),
          // ⚠️ AN ANGLE PASSED AS AN OFFER SILENTLY ENDS THE TEST. The offer lands
          // in EVERY ad's copy, correctly, because a promotion applies to every ad.
          // An angle is the opposite: it is the one thing that makes ONE ad differ.
          // Dogfooded 2026-08-17 — "Angle 3: 3 month challenge ... we refund it"
          // arrived as a guarantee offer and all three ads carried the refund line,
          // so a three-way test became three ads arguing the same thing. Nothing
          // failed; the campaign just could not teach the owner anything.
          //
          // Reported, never blocked: a real campaign-wide deal CAN also be one ad's
          // headline, and that is a legitimate campaign. The owner decides.
          ...(offerAngleMatch && {
            offer_is_an_angle_note:
              `The offer is the same claim as angle "${offerAngleMatch.label}", and by default an offer goes `
              + "into EVERY ad's copy — so all the ads would argue it and the angles stop being a test. Tell "
              + "the user plainly and ask which it is. Campaign-wide promotion → keep it as is. Just that one "
              + "ad's angle → set the offer's applies_to_ad_index to the 0-based index of the ad that runs "
              + `"${offerAngleMatch.label}" and call the build again: the deal stays on that ad and every `
              + "other ad argues its own case. ⚠️ SAYING IT IS FIXED DOES NOT "
              + "FIX IT — the offer is already on the plan, so an answer of \"keep it to one angle\" means "
              + "calling the build again with applies_to_ad_index set. Confirming in prose alone leaves every "
              + "ad carrying the deal.",
          }),
        });
      } catch {
        // The plan emitted fine; only the creative seeding/kick failed. Return the
        // plan so the card still renders — the user can build creatives from the
        // creative phase as a fallback.
        return JSON.stringify({
          plan_id: planId,
          plan_data: planData,
          campaign_entity_id: emitted.campaign_entity_id,
          campaign_name: emitted.campaign_name,
          build_started: false,
          note: "Plan built; creative build didn't start — open the plan to build the ads.",
          ...(leadFormNote && { lead_form_note: leadFormNote }),
          ...(landingPageNote && { landing_page_note: landingPageNote }),
          ...(betNote && { say_the_bet: betNote }),
          ...(restraintNote && { say_what_you_did_not_do: restraintNote }),
        });
      }
    },
  });
}
