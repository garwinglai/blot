/**
 * POST /api/ads/meta/actions/execute
 * Execute a Blot-proposed Meta action after human approval.
 * Thin route: auth, parse, validate, delegate to runAction.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { runAction } from "./runAction";

const ALLOWED_ACTIONS = ["create_campaign", "duplicate_campaign", "update_campaign", "push_campaign"];

export async function POST(request) {
  const { integration, supabase, error: intError, status: intStatus } = await getMetaIntegration();

  if (intError || !integration) {
    return NextResponse.json(
      { error: intError || "Meta integration not found" },
      { status: intStatus || 401 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { action, payload } = body;
  if (!action || typeof action !== "string") {
    return NextResponse.json({ error: "Missing or invalid action" }, { status: 400 });
  }
  if (!ALLOWED_ACTIONS.includes(action)) {
    return NextResponse.json(
      { error: `Invalid action. Must be one of: ${ALLOWED_ACTIONS.join(", ")}` },
      { status: 400 }
    );
  }
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ error: "Missing or invalid payload" }, { status: 400 });
  }

  try {
    const result = await runAction(action, payload, {
      token: integration.access_token,
      defaultAdAccountId: integration.ad_account_id ?? null,
    });

    // Write Meta campaign ID back to the linked plan
    if (action === "create_campaign" && result.result?.campaignId && payload.planId) {
      await supabase
        .from("campaign_plans")
        .update({ campaign_id: result.result.campaignId })
        .eq("id", payload.planId);
    }

    return NextResponse.json(result);
  } catch (err) {
    if (err.message && !err.code) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
