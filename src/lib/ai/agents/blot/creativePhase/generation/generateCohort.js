/**
 * generateCohort — one LLM call producing the entire cohort's copy.
 *
 * Replaces the per-ad loop (generateSingleAd, still used for single-ad
 * regeneration). One structured-output call returns every ad across every
 * angle plus a differentiation_plan, so the model guarantees the set is
 * mutually distinct — no repeated headlines, openings, or hooks. See
 * cohortSchema.js for the why.
 *
 * Token budget scales with ad count so a large cohort can't truncate mid-
 * array (a truncated array fails JSON parse → NoObjectGeneratedError).
 * Wall-clock budget is generous: this is the whole set in one call, and it
 * runs in the background after angle approval.
 */

import { generateObjectWithFallback } from "@/lib/ai";
import { cohortCreativeSchema } from "./cohortSchema";
import { validateGeneratedAd, joinBreakdown } from "./singleAdSchema";
import { buildCohortPrompt } from "./buildCohortPrompt";
import { frameworkForAngle } from "./frameworks";
import { sanitizeGeneratedAd } from "./sanitizeCopy";
import { detectFabricatedSocialProof, fabricationCorrections } from "./fabricationGuard";
import { generateSingleAd } from "./generateSingleAd";

const COHORT_TIMEOUT_MS = 180000; // 3 min for the whole set

/**
 * @param {object} args
 * @param {object} args.ctx       creative-phase context (built once)
 * @param {object[]} args.angles  proposed.angles
 * @param {{ad_index:number, angle_label:string}[]} args.targets  ads to produce
 * @returns {Promise<{ ads: object[], differentiation_plan: string }>}
 */
export async function generateCohort({ ctx, angles, targets }) {
  const prompt = buildCohortPrompt({ ctx, angles, targets });

  // ~900 output tokens per ad (concise CoT + slot breakdown + fields) plus a
  // ~1500-token floor for the differentiation_plan. Capped so we never ask
  // for more than the model will give in one shot.
  const maxOutputTokens = Math.min(16000, 1500 + targets.length * 900);

  const callPromise = generateObjectWithFallback("chat", {
    schema: cohortCreativeSchema,
    prompt,
    temperature: 0.7,
    maxOutputTokens,
  });

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("cohort_generation_timeout")), COHORT_TIMEOUT_MS),
  );

  const { object } = await Promise.race([callPromise, timeoutPromise]);

  const anglesByLabel = new Map((angles || []).map((a) => [a.label, a]));
  const ads = Array.isArray(object.ads) ? object.ads : [];

  for (const ad of ads) {
    // Strip AI punctuation (em dashes, semicolons) deterministically before
    // anything else reads the copy — the prompt blocklist doesn't hold, so
    // this is the guarantee. Runs on the breakdown slots too, so the joined
    // primary_text below is already clean.
    sanitizeGeneratedAd(ad);

    // Trust the breakdown over the emitted primary_text — downstream reads
    // primary_text, so the joined version must win on any drift.
    const joined = joinBreakdown(ad.primary_text_breakdown);
    if (joined && joined !== ad.primary_text) ad.primary_text = joined;

    // Stamp the framework id from this ad's angle so applyCohortToDraft can
    // persist it for future per-slot regen.
    const angle = anglesByLabel.get(ad.angle_label) || null;
    const framework = frameworkForAngle(angle || {});
    ad.framework_id = framework.id;

    const warnings = validateGeneratedAd(ad, framework);
    if (warnings.length > 0) {
      console.log("[generateCohort] warnings", {
        ad_index: ad.ad_index,
        angle: ad.angle_label,
        framework: framework.id,
        warnings,
      });
    }
  }

  // Deterministic fabrication guard — never ship invented social proof. The
  // prompt forbids it, but the model still reaches for "10/10" / "thousands
  // switched" when it has nothing real. Detect offenders and regenerate just
  // those ads ONCE with an explicit correction. If a regen still fabricates we
  // log it loudly and ship the regen anyway — generation must not hard-block on
  // a stubborn model (prevention + this pass make a repeat rare). Iterate a
  // snapshot so the in-place replacement below doesn't disturb the loop.
  for (const ad of [...ads]) {
    const findings = detectFabricatedSocialProof(ad);
    if (findings.length === 0) continue;
    const angle = anglesByLabel.get(ad.angle_label) || null;
    console.warn("[generateCohort] fabricated social proof → corrective regen", {
      ad_index: ad.ad_index,
      angle: ad.angle_label,
      findings: findings.map((f) => ({ kind: f.kind, text: f.text })),
    });
    try {
      const priorOpenings = ads
        .filter((a) => a !== ad && a.angle_label === ad.angle_label)
        .map((a) => ({ opening: a.primary_text_breakdown?.[0]?.text || "" }));
      const fixed = await generateSingleAd({
        ctx,
        angle,
        adIndex: ad.ad_index,
        priorAdsInAngle: priorOpenings,
        corrections: fabricationCorrections(findings),
      });
      sanitizeGeneratedAd(fixed);
      const joinedFixed = joinBreakdown(fixed.primary_text_breakdown);
      if (joinedFixed && joinedFixed !== fixed.primary_text) fixed.primary_text = joinedFixed;
      // Preserve cohort-only fields generateSingleAd doesn't set.
      fixed.ad_index = ad.ad_index;
      fixed.angle_label = ad.angle_label;
      const i = ads.indexOf(ad);
      if (i !== -1) ads[i] = fixed;
      const still = detectFabricatedSocialProof(fixed);
      if (still.length > 0) {
        console.error("[generateCohort] corrective regen STILL fabricated — shipping flagged", {
          ad_index: fixed.ad_index,
          findings: still.map((f) => ({ kind: f.kind, text: f.text })),
        });
      }
    } catch (err) {
      console.error("[generateCohort] corrective regen failed — keeping original (flagged)", {
        ad_index: ad.ad_index,
        error: err?.message,
      });
    }
  }

  return { ads, differentiation_plan: object.differentiation_plan || "" };
}
