// The stages every push goes through server-side (see services/meta/campaigns/
// push.js). The modal walks these optimistically while the request is in
// flight, then reconciles the final state against the real response.
export const LAUNCH_STEPS = [
  { key: "review", label: "Reviewing launch readiness", detail: "Pixel, page, and funding checks" },
  { key: "campaign", label: "Creating campaign", detail: "Objective, budget, and bid strategy" },
  { key: "adsets", label: "Building ad sets", detail: "Audience, placements, and schedule" },
  { key: "creatives", label: "Adding creatives", detail: "Images, copy, and tracking links" },
  { key: "finalize", label: "Finalizing", detail: "Saving everything as paused" },
];

/**
 * Deep-link into the AD EDITOR for specific ads, open on the ad itself.
 *
 * ⚠️ `/manage/ads/edit/standalone` IS LOAD-BEARING — NOT `/manage/ads`. The plain
 * ads URL honours `selected_ad_ids` only as a table selection, so the owner lands
 * on the full list of every ad in the account with a row ticked, which is the
 * scavenger hunt this link exists to remove. `edit/standalone` opens the editor
 * where Meta's AI-media checkbox actually lives. The shape is Meta's own, copied
 * from a real Ads Manager URL:
 *
 *   .../manage/ads/edit/standalone?act=…&business_id=…&selected_ad_ids=…
 *     &nav_source=no_referrer&current_step=0
 *
 * `business_id` is included when we have it (it is null on personal ad accounts
 * that never joined a Business Manager) — the editor opens either way, but the
 * link is wrong for a Business-scoped account without it.
 */
export function buildAdsManagerAdUrl(adAccountId, adIds = [], businessId = null) {
  const acct = String(adAccountId || "").replace(/^act_/, "");
  if (!acct) return "https://adsmanager.facebook.com";

  const ids = (adIds || []).filter(Boolean);
  const params = new URLSearchParams({ act: acct });
  if (businessId) params.set("business_id", String(businessId));
  if (ids.length) params.set("selected_ad_ids", ids.join(","));
  params.set("nav_source", "no_referrer");
  params.set("current_step", "0");

  const path = ids.length ? "manage/ads/edit/standalone" : "manage/ads";
  return `https://adsmanager.facebook.com/adsmanager/${path}?${params.toString()}`;
}

// Deep-link straight to this campaign in Meta Ads Manager. Account id is
// stored with the `act_` prefix; the URL wants it bare. Mirrors the audience
// deep-link pattern in AudiencesSection/CustomerDataSection.jsx.
export function buildAdsManagerUrl(adAccountId, metaCampaignId) {
  if (!adAccountId) return "https://adsmanager.facebook.com";
  const acct = String(adAccountId).replace(/^act_/, "");
  const base = `https://business.facebook.com/adsmanager/manage/campaigns?act=${acct}`;
  return metaCampaignId ? `${base}&selected_campaign_ids=${metaCampaignId}` : base;
}

// Stage progression order. The server streams { type:"stage", key, state }
// events keyed to these; reaching a stage implies every earlier one is done.
export const STAGE_ORDER = ["review", "campaign", "adsets", "creatives", "finalize"];

// Modal opens with readiness checks already in flight server-side.
export const INITIAL_STAGES = { review: { state: "active" } };

// Fold a streamed stage event into the stages map. Marks the named stage and
// back-fills every earlier stage to "done" (so a skipped event can't leave a
// gap), but never clobbers an earlier "held" stage.
export function applyStage(prev, { key, state, note }) {
  const idx = STAGE_ORDER.indexOf(key);
  if (idx === -1) return prev;
  const next = { ...prev };
  for (let i = 0; i < idx; i++) {
    const k = STAGE_ORDER[i];
    if (next[k]?.state !== "held") next[k] = { state: "done" };
  }
  next[key] = { state, ...(note ? { note } : {}) };
  return next;
}

// Final, reconciled stages once the push result lands. The creatives row goes
// to "held" (not a green check) when the Meta App is still in review and
// creative creation was skipped — preserving any held note the stream sent.
export function successStages(result, streamed = {}) {
  const warnings = result?.creativeWarnings || [];
  const held = warnings.length > 0;
  const devMode = warnings.some((w) => w?.type === "app_in_dev_mode");
  const creatives = held
    ? {
        state: "held",
        note: streamed?.creatives?.note
          || (devMode ? "Held until your Meta app is approved" : "Some creatives could not be added"),
      }
    : { state: "done", ...(result?.adsCreated ? { note: `${result.adsCreated} ads added` } : {}) };
  return {
    review: { state: "done" },
    campaign: { state: "done" },
    adsets: { state: "done", ...(result?.adSetsCreated ? { note: `${result.adSetsCreated} ad sets created` } : {}) },
    creatives,
    finalize: { state: "done" },
  };
}

// Read the SSE push stream to completion. Calls onStage for each stage event so
// the UI updates live; returns the terminal result/error plus the final stages
// map (used to seed successStages). Resilient to partial frames.
export async function consumeLaunchStream(body, onStage) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let stages = INITIAL_STAGES;
  let result = null;
  let error = null;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 2);
      const dataLine = raw.split("\n").find((l) => l.startsWith("data:"));
      if (!dataLine) continue;
      let evt;
      try { evt = JSON.parse(dataLine.slice(5).trim()); } catch { continue; }
      if (evt.type === "stage") {
        stages = applyStage(stages, evt);
        onStage?.(evt);
      } else if (evt.type === "result") {
        result = evt;
      } else if (evt.type === "error") {
        error = evt.error || "Launch failed.";
      }
    }
  }
  return { result, stages, error };
}
