/**
 * Meta Single Ad Set API
 * GET /api/ads/meta/adsets/[id] - Get a single ad set by ID
 * POST /api/ads/meta/adsets/[id] - Turn one ad set on or off ({ status })
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { updateEntityStatus } from "../../entityStatus";
import { getAdSet } from "@/services/meta";

export async function GET(request, { params }) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Ad Set ID is required" }, { status: 400 });
  }

  try {
    const adset = await getAdSet(integration.access_token, id);

    return NextResponse.json({ adset });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}

/**
 * Turn this ad set on or off. The whole handler is shared with the other
 * level so the two cannot answer differently about the same kind of change.
 */
export async function POST(request, { params }) {
  const { id } = await params;
  return updateEntityStatus(request, id, "adset");
}
