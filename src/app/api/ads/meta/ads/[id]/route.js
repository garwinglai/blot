/**
 * Meta Single Ad API
 * GET /api/ads/meta/ads/[id] - Get a single ad by ID with full creative details
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getAd } from "@/services/meta";

export async function GET(request, { params }) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Ad ID is required" }, { status: 400 });
  }

  try {
    const ad = await getAd(integration.access_token, id);

    return NextResponse.json({ ad });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
