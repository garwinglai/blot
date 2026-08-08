import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { saveImageToAssets } from "@/services/assets";

const MAX_IMAGES = 30;
const BATCH_SIZE = 3;
const ALLOWED_CATEGORIES = ["product", "lifestyle", "general"];

/**
 * POST /api/assets/save-selected
 * Save user-selected images to assets. Used by Shopify product selection and Firecrawl image selection.
 *
 * Body: { images: [{ imageUrl, fileName, category, description?, sourceUrl? }], removeSourceUrls?: string[] }
 * Returns: { saved: number, failed: number, removed: number, assets: [] }
 */
export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return Response.json({ error: authError }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body?.images || !Array.isArray(body.images)) {
    return Response.json({ error: "images array is required" }, { status: 400 });
  }

  // Remove deselected assets by source_url
  let removed = 0;
  if (Array.isArray(body.removeSourceUrls) && body.removeSourceUrls.length > 0) {
    const urlsToRemove = body.removeSourceUrls.filter((u) => typeof u === "string").slice(0, MAX_IMAGES);
    if (urlsToRemove.length > 0) {
      const { count } = await supabase
        .from("assets")
        .delete({ count: "exact" })
        .eq("user_id", user.id)
        .in("source_url", urlsToRemove);
      removed = count || 0;
    }
  }

  if (body.images.length > MAX_IMAGES) {
    return Response.json({ error: `Maximum ${MAX_IMAGES} images allowed` }, { status: 400 });
  }

  // Validate and filter images
  const validImages = body.images.filter((img) => {
    if (!img.imageUrl || typeof img.imageUrl !== "string") return false;
    if (isBlockedUrl(img.imageUrl)) return false;
    if (img.category && !ALLOWED_CATEGORIES.includes(img.category)) return false;
    return true;
  });

  if (validImages.length === 0) {
    return Response.json({ saved: 0, failed: 0, assets: [] });
  }

  // Deduplicate against existing assets
  const { data: existing } = await supabase
    .from("assets")
    .select("source_url")
    .eq("user_id", user.id)
    .not("source_url", "is", null);
  const existingUrls = new Set((existing || []).map((a) => a.source_url));
  const newImages = validImages.filter((img) => !existingUrls.has(img.sourceUrl || img.imageUrl));

  if (newImages.length === 0) {
    return Response.json({ saved: 0, failed: 0, assets: [], message: "All images already imported" });
  }

  // Save in batches of BATCH_SIZE
  const savedAssets = [];
  const errors = [];
  let failed = 0;

  for (let i = 0; i < newImages.length; i += BATCH_SIZE) {
    const batch = newImages.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((img) =>
        saveImageToAssets({
          imageUrl: img.imageUrl,
          fileName: img.fileName || "Image",
          userId: user.id,
          supabase,
          category: img.category || "general",
          description: img.description || null,
          sourceUrl: img.sourceUrl || img.imageUrl,
          productId: img.productDbId || null,
          sortOrder: img.sortOrder ?? 0,
        })
      )
    );

    for (const result of results) {
      if (result.status === "fulfilled" && result.value.success) {
        savedAssets.push(result.value.data);
      } else {
        failed++;
        // Carry the reason back to the caller. Returning a bare count left the
        // UI free to invent a cause, which it did.
        errors.push(
          result.status === "rejected"
            ? result.reason?.message || "Unknown error"
            : result.value?.error || "Unknown error"
        );
      }
    }
  }

  console.log(`[Save Selected] Saved ${savedAssets.length}/${newImages.length} images for user ${user.id}`);
  if (errors.length) console.error("[Save Selected] Failures:", errors);

  return Response.json({
    saved: savedAssets.length,
    failed,
    removed,
    assets: savedAssets,
    ...(errors.length ? { errors } : {}),
  });
}
