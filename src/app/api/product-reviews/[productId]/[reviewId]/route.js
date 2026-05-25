/**
 * DELETE /api/product-reviews/:productId/:reviewId
 * Removes a single review and recomputes products.review_summary.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { recomputeReviewSummary } from "@/lib/products/recomputeReviewSummary";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { productId, reviewId } = await params;
    if (!productId || !UUID_PATTERN.test(productId)) {
      return NextResponse.json({ error: "Invalid product id" }, { status: 400 });
    }
    if (!reviewId || !UUID_PATTERN.test(reviewId)) {
      return NextResponse.json({ error: "Invalid review id" }, { status: 400 });
    }

    const { error: delErr } = await supabase
      .from("product_reviews")
      .delete()
      .eq("id", reviewId)
      .eq("product_id", productId)
      .eq("user_id", user.id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    const summary = await recomputeReviewSummary(supabase, {
      userId: user.id,
      productId,
    });

    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    console.error("[product-reviews DELETE]", err);
    return NextResponse.json({ error: err?.message || "Failed to delete review" }, { status: 500 });
  }
}
