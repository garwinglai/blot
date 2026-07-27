/**
 * POST /api/products/:id/refresh-bands — Manual refresh of cached bands.
 *
 * Path C: bands are cached on `products.expected_bands`. This endpoint
 * forces a refresh regardless of TTL or dimension state. Use cases:
 *   - User-triggered "Refresh benchmarks" button on product page
 *   - Bootstrap a product that's never had bands resolved
 *   - Manual recovery after a failed initial fetch
 *
 * Background cron + product setup hook trigger the same service without
 * needing this endpoint.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { refreshProductBands } from "@/services/benchmarks/refreshProductBands";
import { outOfCreditsResponse } from "@/lib/billing/creditGate";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Benchmark refresh runs a premium LLM + web search — gate before it.
    const gate = await outOfCreditsResponse(user.id, supabase);
    if (gate) return gate;

    const { id } = await params;

    // Ownership check — refreshProductBands trusts its input; gate it here.
    const { data: product, error: ownErr } = await supabase
      .from("products")
      .select("id")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (ownErr || !product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    // refreshProductBands meters its own expensive cascade to the product owner,
    // so this manual refresh is billed without wrapping it here.
    const result = await refreshProductBands({ supabase, productId: id, force: true });

    if (!result.refreshed) {
      return NextResponse.json({ ok: false, ...result }, { status: 200 });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[products/refresh-bands]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
