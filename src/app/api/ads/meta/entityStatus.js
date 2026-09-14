/**
 * Turn one ad set or one ad on or off on Meta.
 *
 * Shared by /api/ads/meta/adsets/[id] and /api/ads/meta/ads/[id] so the two
 * levels cannot drift in what they accept, what they refuse, or what they
 * report back. Both are a POST on the entity the caller already GETs, rather
 * than a new /status sub-route, because there is nothing else about an ad set
 * you would ever POST to a different address.
 *
 * ⚠️ This spends money turning something on and stops collecting it turning
 * something off, so it never answers from the request it just sent. It writes,
 * reads the entity back, and returns Meta's own two statuses: what the switch
 * is set to (configured) and what Meta is actually doing (effective). They
 * disagree all the time — an ad set switched on under a paused campaign is
 * configured ACTIVE and effectively CAMPAIGN_PAUSED — and the caller needs
 * both to tell the owner the truth instead of a cheerful "done".
 *
 * ⚠️ The token is the authorization boundary, same as every other route on this
 * surface. A Meta access token cannot write to an ad account the person doesn't
 * administer; Meta answers code 200 and handleMetaError turns that into a 403.
 * We deliberately do NOT additionally match the entity's account against
 * `integration.ad_account_id` — that column holds one of the user's ad accounts
 * (there is a row per account), so matching on it would reject legitimate writes
 * to every account but the first.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { setEntityStatusVerified } from "@/services/meta/campaigns/write";

// Only the two an owner can move between. ARCHIVED and DELETED are removals, not
// a pause, and they are not undoable from a toggle — they need their own
// deliberate surface, not a switch someone can brush past.
const ALLOWED = ["ACTIVE", "PAUSED"];

const LABEL = { adset: "Ad set", ad: "Ad" };

export async function updateEntityStatus(request, id, level) {
  // Who is asking, before anything else is read or reported.
  const { integration, supabase, error, status: intStatus } = await getMetaIntegration();
  if (error) {
    return NextResponse.json({ error }, { status: intStatus });
  }

  if (!id) {
    return NextResponse.json({ error: `${LABEL[level]} ID is required` }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const status = typeof body?.status === "string" ? body.status.toUpperCase() : null;
  if (!ALLOWED.includes(status)) {
    return NextResponse.json(
      { error: `status must be one of: ${ALLOWED.join(", ")}` },
      { status: 400 },
    );
  }

  try {
    const read = await setEntityStatusVerified(integration.access_token, id, status);
    return NextResponse.json({
      success: true,
      id,
      level,
      requested: status,
      configuredStatus: read.configuredStatus,
      effectiveStatus: read.effectiveStatus,
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, {
      supabase,
      integrationId: integration?.id,
      metadata: integration?.metadata,
    });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
