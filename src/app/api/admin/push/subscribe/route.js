/**
 * POST   /api/admin/push/subscribe — register this device for admin push.
 * DELETE /api/admin/push/subscribe — unregister it.
 *
 * Both gate themselves. `src/middleware.js` short-circuits every path under
 * `/api/`, so the `@blot.dev` check that protects the admin PAGES never runs
 * here — `requireAdmin()` is the only thing in front of this table.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { createAdminClient } from "@/services/database/admin";

export const runtime = "nodejs";

export async function POST(request) {
  const { user, error: authError, status } = await requireAdmin();
  if (authError) return NextResponse.json({ error: authError }, { status });

  let subscription;
  try {
    ({ subscription } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ error: "Incomplete subscription." }, { status: 400 });
  }

  // Upsert on endpoint, not insert. Chrome hands back the same endpoint for a
  // registration it already has, so a plain insert would 23505 the second time
  // you opened the app on the same phone.
  const { error } = await createAdminClient()
    .from("admin_push_subscriptions")
    .upsert(
      {
        user_id: user.id,
        email: user.email,
        endpoint,
        p256dh,
        auth,
        user_agent: request.headers.get("user-agent")?.slice(0, 500) || null,
      },
      { onConflict: "endpoint" }
    );

  if (error) {
    console.error("[push/subscribe] upsert failed:", error.message);
    return NextResponse.json({ error: "Could not save subscription." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request) {
  const { error: authError, status } = await requireAdmin();
  if (authError) return NextResponse.json({ error: authError }, { status });

  let endpoint;
  try {
    ({ endpoint } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!endpoint) return NextResponse.json({ error: "Missing endpoint." }, { status: 400 });

  await createAdminClient().from("admin_push_subscriptions").delete().eq("endpoint", endpoint);
  return NextResponse.json({ ok: true });
}
