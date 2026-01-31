/**
 * Meta Single Campaign API
 * GET /api/ads/meta/campaigns/[id] - Get a single campaign by ID
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getCampaign } from "@/services/meta";

export async function GET(request, { params }) {
  const { integration, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Campaign ID is required" }, { status: 400 });
  }

  // Parse query parameters
  const { searchParams } = new URL(request.url);
  const datePreset = searchParams.get("datePreset");

  try {
    const campaign = await getCampaign(integration.access_token, id, {
      datePreset: datePreset || undefined,
    });

    return NextResponse.json({ campaign });
  } catch (err) {
    const { error: errMsg, status: errStatus } = handleMetaError(err);
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
