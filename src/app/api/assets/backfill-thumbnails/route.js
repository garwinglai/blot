/**
 * POST /api/assets/backfill-thumbnails
 *
 * One-off (re-runnable) backfill: generates thumbnails for the signed-in user's
 * existing image assets that don't have one yet. Skips assets whose thumb already
 * exists, processes in small concurrent batches, and caps work per invocation so
 * it stays inside the function timeout. Returns counts + `remaining` so a large
 * library can be finished by calling again.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { deriveThumbPath, uploadThumbnail } from "@/services/assets/thumbnails";
import { NextResponse } from "next/server";

export const maxDuration = 300;

const MAX_PER_RUN = 200;
const BATCH = 5;

export async function POST() {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { data: assets, error: fetchError } = await supabase
    .from("assets")
    .select("id, storage_path, mime_type")
    .eq("user_id", user.id)
    .eq("file_type", "image");

  if (fetchError) {
    return NextResponse.json({ error: "Failed to fetch assets" }, { status: 500 });
  }

  // Existing thumbs under the user's thumbs/ folder (skip re-generating).
  const { data: existing } = await supabase.storage
    .from("assets")
    .list(`${user.id}/thumbs`, { limit: 1000 });
  const have = new Set((existing || []).map((f) => `${user.id}/thumbs/${f.name}`));

  const todo = (assets || []).filter((a) => {
    const t = deriveThumbPath(a.storage_path);
    return t && !have.has(t);
  });

  const slice = todo.slice(0, MAX_PER_RUN);
  let done = 0;
  let failed = 0;

  for (let i = 0; i < slice.length; i += BATCH) {
    const batch = slice.slice(i, i + BATCH);
    await Promise.all(
      batch.map(async (a) => {
        const { data: blob, error: dlError } = await supabase.storage
          .from("assets")
          .download(a.storage_path);
        if (dlError || !blob) { failed++; return; }
        const buffer = Buffer.from(await blob.arrayBuffer());
        const thumbPath = await uploadThumbnail({
          supabase,
          storagePath: a.storage_path,
          sourceBuffer: buffer,
          mimeType: a.mime_type,
        });
        if (thumbPath) done++;
        else failed++;
      })
    );
  }

  return NextResponse.json({
    total: todo.length,
    processed: slice.length,
    done,
    failed,
    remaining: Math.max(0, todo.length - slice.length),
  });
}
