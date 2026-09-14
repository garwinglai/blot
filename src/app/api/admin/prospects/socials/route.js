/**
 * POST /api/admin/prospects/socials — read one batch of business websites for
 * their TikTok / LinkedIn / Instagram profiles.
 *
 * Essentially free: the fetches are plain HTTP, no API. The only spend is a
 * single ScrapeCreators call to recover a website_url that a swept row is
 * missing, and that result is cached on the row forever after.
 *
 * Returns { attempted, instagram, tiktok, linkedin, failed, remaining }.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { resolveSocialsBatch } from "@/lib/admin/prospects/resolveSocials";

export const maxDuration = 300;

export async function POST(request) {
  const { error, status } = await requireAdmin();
  if (error) return NextResponse.json({ error }, { status });

  try {
    const body = await request.json().catch(() => ({}));
    return NextResponse.json(await resolveSocialsBatch(body.listId || null, Number(body.limit) || 10));
  } catch (err) {
    console.error("[admin/prospects/socials] error:", err?.message);
    return NextResponse.json({ error: err?.message || "Socials lookup failed" }, { status: 500 });
  }
}
