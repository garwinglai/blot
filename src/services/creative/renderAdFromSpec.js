/**
 * Render ONE ad spec to a stored image — the reusable tail of the creative
 * pipeline, with no `creative_experiments` row in sight.
 *
 * renderCreativeBatch owned this logic inline, which coupled every render to an
 * experiment row. Chat has the copy in hand and no experiment, so the batch
 * orchestrator now calls this per variation and the `design_ad` tool calls it
 * once. One implementation, two entry points.
 *
 *   render → quality gates → (adaptive re-render on a contrast correction) → save
 *
 * NOT metered, on purpose. This is our own Puppeteer running on our own compute,
 * not a vendor generation, so there is nothing to reserve or refund. The only
 * billable parts of a Track C ad are the LLM copy call upstream and background
 * removal, both metered by their own callers. If this ever starts calling a paid
 * service, it needs a meter — see runFalOp's contract.
 *
 * @param {Object} args
 * @param {Object} args.spec — VariationSpec (templateKey, dimensions, copy, brandColors, typography)
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} [args.fileName] — storage name; defaults to template + ratio
 * @param {string|null} [args.description] — asset description for the library
 * @returns {Promise<{ok: true, url, storagePath, assetId, scores, warnings} | {ok: false, error, warnings}>}
 */

import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { renderAd } from "./renderAd";
import { runQualityGates } from "./qualityGates";

/**
 * Render + quality-gate ONE spec to PNG bytes. No storage, no DB.
 *
 * Split out because the two callers want different endings. The batch path
 * saves a library asset; the chat tool must NOT — a generated image is a
 * proposal until the owner clicks save (see emitGeneratedImage), and writing an
 * asset on creation is what once filled the library with rejects.
 *
 * @returns {Promise<{ok: true, buffer: Buffer, scores, warnings} | {ok: false, error, warnings}>}
 */
export async function renderCheckedAd(spec) {
  const warnings = [];

  let buffer = await renderAd(spec);
  let gates = await runQualityGates(buffer, spec);

  // A contrast failure is correctable, not fatal: the gate hands back the text
  // colour that WOULD pass, so re-render with it rather than dropping the ad.
  if (gates.corrections.length > 0) {
    const corrected = { ...spec };
    for (const c of gates.corrections) {
      if (c.type === "textColor") {
        corrected.brandColors = { ...corrected.brandColors, text: c.value };
      }
    }
    buffer = await renderAd(corrected);
    gates = await runQualityGates(buffer, corrected);
  }

  warnings.push(...gates.warnings);
  if (!gates.pass) {
    return { ok: false, error: "The rendered ad failed a quality check.", warnings };
  }
  return { ok: true, buffer, scores: gates.scores, warnings };
}

export async function renderAdFromSpec({ spec, supabase, userId, fileName = null, description = null }) {
  const checked = await renderCheckedAd(spec);
  if (!checked.ok) return checked;

  const { buffer, scores, warnings } = checked;
  const ratio = String(spec.aspectRatio || "1:1").replace(":", "x");
  const { success, data, error } = await saveImageToAssets({
    buffer,
    contentType: "image/png",
    fileName: fileName || `ad_${spec.templateKey}_${ratio}`,
    userId,
    supabase,
    category: "general",
    description: description || [spec.hookText, spec.headline].filter(Boolean).join(" — ").slice(0, 100) || null,
  });

  if (!success) {
    return { ok: false, error: error || "Couldn't save the rendered ad.", warnings };
  }

  return {
    ok: true,
    url: data.url,
    storagePath: data.storage_path,
    assetId: data.id || null,
    scores,
    warnings,
  };
}
