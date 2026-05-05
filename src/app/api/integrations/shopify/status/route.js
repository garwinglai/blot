/**
 * GET /api/integrations/shopify/status
 *
 * Lightweight check: is Shopify connected, and which shop domain are we
 * connected to? Used by the brand kit's "Shopify detected" prompt to compare
 * against a freshly-scraped URL so we only nudge the user when there's
 * actually nothing connected (or the connected store is a different one).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: integration } = await supabase
    .from("user_integrations")
    .select("metadata")
    .eq("user_id", user.id)
    .eq("platform", "shopify")
    .is("disconnected_at", null)
    .maybeSingle();

  return NextResponse.json({
    connected: Boolean(integration),
    shopDomain: integration?.metadata?.shop_domain || null,
  });
}
