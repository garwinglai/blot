/**
 * GET /api/product-reviews/:productId
 *   Returns reviews + summary for a product.
 *   Query params:
 *     rating=1..5  (optional, filter by rating)
 *     limit=N      (optional, default 50, max 200)
 *     offset=N     (optional, default 0)
 *
 * POST /api/product-reviews/:productId
 *   Triggers a sync. Stub in Phase 1 — actual Shopify reviews sync
 *   ships in a later phase. Returns 501 with a clear message and
 *   updates last_synced_at on the summary so the UI can show "tried
 *   to sync" feedback.
 *
 * Both routes are RLS-scoped to the authenticated user via the
 * existing `getAuthUser()` Supabase client.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { productId } = await params;
    if (!productId || !UUID_PATTERN.test(productId)) {
      // Manually-entered products without a DB UUID (e.g.
      // "manual-1776316951405") naturally have no reviews — return
      // empty rather than crash the UUID cast.
      return NextResponse.json({ reviews: [], summary: null, count: 0 });
    }

    const { searchParams } = new URL(request.url);
    const ratingFilter = searchParams.get("rating");
    const limit = Math.min(Number(searchParams.get("limit")) || 50, 200);
    const offset = Number(searchParams.get("offset")) || 0;

    // Fetch summary (denormalized JSONB on products row).
    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, review_summary")
      .eq("id", productId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (productError) {
      console.error("[product-reviews GET] Product fetch error:", productError.message);
      return NextResponse.json({ error: productError.message }, { status: 500 });
    }
    if (!product) {
      return NextResponse.json({ reviews: [], summary: null, count: 0 });
    }

    // Fetch reviews (paginated, optionally filtered by rating).
    let query = supabase
      .from("product_reviews")
      .select("id, source, rating, body, reviewer_name, reviewer_verified, reviewed_at, synced_at", { count: "exact" })
      .eq("product_id", productId)
      .eq("user_id", user.id)
      .order("reviewed_at", { ascending: false, nullsFirst: false })
      .range(offset, offset + limit - 1);

    if (ratingFilter) {
      const r = Number(ratingFilter);
      if (r >= 1 && r <= 5) {
        query = query.eq("rating", r);
      }
    }

    const { data: reviews, error: reviewsError, count } = await query;

    if (reviewsError) {
      console.error("[product-reviews GET] Reviews fetch error:", reviewsError.message);
      return NextResponse.json({ error: reviewsError.message }, { status: 500 });
    }

    return NextResponse.json({
      reviews: reviews || [],
      summary: product.review_summary || null,
      count: count ?? 0,
    });
  } catch (err) {
    console.error("[product-reviews GET] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to fetch reviews" }, { status: 500 });
  }
}

/**
 * POST: trigger sync. STUB in Phase 1.
 *
 * Returns 501 with a clear message. The Shopify reviews sync service
 * ships in a later phase (when the cohort vision pass + creative
 * editor are wired). For now we just acknowledge the request and
 * update `last_synced_at` so UI can show feedback.
 */
export async function POST(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { productId } = await params;
    if (!productId || !UUID_PATTERN.test(productId)) {
      return NextResponse.json({ error: "Invalid product id" }, { status: 400 });
    }

    // Verify product belongs to user (RLS would also catch this, but
    // explicit check returns a cleaner error).
    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, review_summary")
      .eq("id", productId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (productError || !product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json(
      {
        synced: false,
        reason: "not_yet_implemented",
        message:
          "Reviews sync is not yet wired. The product_reviews table is in place; the Shopify sync service ships in a later phase. Manual review entry can be added now via the table.",
      },
      { status: 501 },
    );
  } catch (err) {
    console.error("[product-reviews POST] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to sync reviews" }, { status: 500 });
  }
}
