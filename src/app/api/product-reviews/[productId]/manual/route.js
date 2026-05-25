/**
 * POST /api/product-reviews/:productId/manual
 *
 * Manually add a review for a product. Used while the Shopify sync
 * service isn't wired — the user can type in reviews they have from
 * elsewhere so Blot's creative phase has real social-proof material.
 *
 * Body: { rating: 1-5, body: string, reviewer_name?: string, reviewer_verified?: boolean }
 *
 * Recomputes products.review_summary after insert so the row UI stays
 * accurate without an extra fetch.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { recomputeReviewSummary } from "@/lib/products/recomputeReviewSummary";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { productId } = await params;
    if (!productId || !UUID_PATTERN.test(productId)) {
      return NextResponse.json({ error: "Invalid product id" }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const rating = Number(body?.rating);
    const reviewBody = typeof body?.body === "string" ? body.body.trim() : "";
    const reviewerName = typeof body?.reviewer_name === "string" ? body.reviewer_name.trim() : null;
    const reviewerVerified = body?.reviewer_verified === true;

    if (!(rating >= 1 && rating <= 5)) {
      return NextResponse.json({ error: "rating must be 1–5" }, { status: 400 });
    }
    if (!reviewBody) {
      return NextResponse.json({ error: "body is required" }, { status: 400 });
    }

    const { data: product } = await supabase
      .from("products")
      .select("id")
      .eq("id", productId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("product_reviews")
      .insert({
        user_id: user.id,
        product_id: productId,
        source: "manual",
        source_review_id: `manual-${Date.now()}`,
        rating,
        body: reviewBody,
        reviewer_name: reviewerName || null,
        reviewer_verified: reviewerVerified,
        reviewed_at: new Date().toISOString(),
        synced_at: new Date().toISOString(),
      })
      .select("id, source, rating, body, reviewer_name, reviewer_verified, reviewed_at, synced_at")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    const summary = await recomputeReviewSummary(supabase, {
      userId: user.id,
      productId,
    });

    return NextResponse.json({ review: inserted, summary });
  } catch (err) {
    console.error("[product-reviews/manual POST]", err);
    return NextResponse.json({ error: err?.message || "Failed to add review" }, { status: 500 });
  }
}
