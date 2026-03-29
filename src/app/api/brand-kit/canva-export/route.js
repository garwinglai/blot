/**
 * POST /api/brand-kit/canva-export
 *
 * Exports selected Canva designs as PNGs and saves them as brand assets.
 * Uses the Canva Export API (async job) + saveImageToAssets().
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { refreshCanvaToken } from "@/services/integrations/canva";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";

const CANVA_API = "https://api.canva.com/rest/v1";
const MAX_DESIGNS = 10;
const BATCH_SIZE = 3;
const MAX_POLL_TIME = 30000;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: authError }, { status: 401 });

  try {
    const { designIds, designTitles = {} } = await request.json();
    if (!Array.isArray(designIds) || designIds.length === 0) {
      return NextResponse.json({ error: "designIds required" }, { status: 400 });
    }
    if (designIds.length > MAX_DESIGNS) {
      return NextResponse.json({ error: `Max ${MAX_DESIGNS} designs` }, { status: 400 });
    }

    const { data: integration } = await supabase
      .from("user_integrations")
      .select("id, access_token, refresh_token, token_expires_at")
      .eq("user_id", user.id)
      .eq("platform", "canva")
      .eq("is_active", true)
      .maybeSingle();

    if (!integration?.access_token) {
      return NextResponse.json({ error: "canva_not_connected" }, { status: 400 });
    }

    let token = integration.access_token;
    if (new Date(integration.token_expires_at) < new Date()) {
      try {
        token = await refreshCanvaToken(supabase, integration);
      } catch {
        return NextResponse.json({ error: "token_expired" }, { status: 401 });
      }
    }

    // Process in batches to respect rate limits (20 exports/min)
    const results = [];
    for (let i = 0; i < designIds.length; i += BATCH_SIZE) {
      const batch = designIds.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map((id) => exportAndSaveDesign(id, designTitles[id] || "Canva Design", token, user.id, supabase))
      );
      results.push(...batchResults);
    }

    const imported = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;
    console.log(`[Canva Export] Done: ${imported} imported, ${failed} failed`);

    return NextResponse.json({ results, imported, failed });
  } catch (err) {
    console.error("[Canva Export] Error:", err.message);
    return NextResponse.json({ error: "unexpected", message: err.message }, { status: 500 });
  }
}

async function exportAndSaveDesign(designId, title, token, userId, supabase) {
  try {
    // 1. Create export job (first page only, PNG)
    const exportRes = await fetch(`${CANVA_API}/exports`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        design_id: designId,
        format: { type: "png", pages: [1] },
      }),
    });

    if (!exportRes.ok) {
      const err = await exportRes.json().catch(() => ({}));
      return { designId, success: false, error: err.message || `Export failed (${exportRes.status})` };
    }

    const { job } = await exportRes.json();

    // 2. Poll for completion with exponential backoff
    const downloadUrl = await pollExportJob(job.id, token);
    if (!downloadUrl) {
      return { designId, success: false, error: "Export timed out" };
    }

    // 3. Download + save to Supabase storage
    const sanitizedName = title.replace(/[^a-zA-Z0-9_\- ]/g, "").trim().replace(/\s+/g, "_") || "canva_design";
    const result = await saveImageToAssets({
      imageUrl: downloadUrl,
      fileName: sanitizedName,
      userId,
      supabase,
      category: "general",
      description: `Imported from Canva: ${title}`,
      sourceUrl: `https://www.canva.com/design/${designId}`,
    });

    if (!result.success) {
      return { designId, success: false, error: result.error };
    }

    return { designId, success: true, asset: result.data };
  } catch (err) {
    console.error(`[Canva Export] Design ${designId} failed:`, err.message);
    return { designId, success: false, error: err.message };
  }
}

async function pollExportJob(jobId, token) {
  const start = Date.now();
  let delay = 1000;

  while (Date.now() - start < MAX_POLL_TIME) {
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 2, 8000);

    const res = await fetch(`${CANVA_API}/exports/${jobId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) continue;
    const { job } = await res.json();

    if (job.status === "success" && job.urls?.length > 0) return job.urls[0];
    if (job.status === "failed") {
      console.error(`[Canva Export] Job ${jobId} failed:`, job.error?.message);
      return null;
    }
  }

  return null;
}
