/**
 * Draws a draft's ads the way the open campaign page does, then puts them on disk.
 *
 * ⚠️ THE PAGE RUNS GENERATION, SO WITH NOBODY WATCHING NOTHING IS DRAWN. A build only marks the
 * draft `generating`; the page then calls run-generation until the server stops answering
 * `incomplete` (campaign-scenarios/run.mjs finishBuild, same loop). Lean runs call this only
 * for scenarios that draw (owner call 2026-10-30), so the rest end at a plan with empty ads.
 */
import path from "node:path";
import { loadDraft } from "@/lib/ads/cohortDraft/draftStore";
import { call } from "./session";

const PASSES = 12;

export async function drawDraft({ base, cookie, admin, userId, planId, dir, fs, skip = [] }) {
  const passes = [];
  for (let i = 0; i < PASSES; i += 1) {
    const { status, raw } = await call(base, `/api/cohort-drafts/${planId}/run-generation`, cookie, {});
    let body = {};
    try { body = JSON.parse(raw || "{}"); } catch { body = {}; }
    passes.push(body.status || status);
    if (status >= 300 || !body.incomplete) break;
  }
  const draft = await loadDraft(admin, userId, planId);
  const boxes = (draft?.creatives || []).filter((b) => !skip.includes(b.asset_id));
  const ids = boxes.map((b) => b.asset_id).filter(Boolean);
  const { data: assets } = ids.length ? await admin.from("assets").select("id, storage_path").in("id", ids) : { data: [] };
  const pathOf = new Map((assets || []).map((a) => [a.id, a.storage_path]));
  const files = [];
  for (const box of boxes) {
    const at = pathOf.get(box.asset_id);
    const { data: blob } = at ? await admin.storage.from("assets").download(at) : { data: null };
    if (!blob) continue;
    const file = path.join(dir, `ad${box.ad_index + 1}.png`);
    fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
    files.push({ file, angle: box.angle?.label || null, words: box.angle?.hook || null });
  }
  return { passes, ads: boxes.length, files };
}

/** The pictures a draft already has, so a later draw saves only the new ones. */
export async function drawnAssets(admin, userId, planId) {
  const draft = await loadDraft(admin, userId, planId);
  return (draft?.creatives || []).map((b) => b.asset_id).filter(Boolean);
}
