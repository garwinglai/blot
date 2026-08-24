/**
 * POST /api/admin/push/test — send yourself a push right now.
 *
 * Exists because the alternative way to verify push works is to wait for a real
 * stranger to sign up, and a silent failure (wrong VAPID key, revoked
 * permission, battery optimisation eating the delivery) is indistinguishable
 * from nobody having signed up yet. This turns that into a two-second check.
 *
 * Gates itself — middleware skips /api/. See the note in ../subscribe/route.js.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { sendAdminPush } from "@/services/push/sendAdminPush";
import { isPushConfigured } from "@/services/push/vapid";

export const runtime = "nodejs";

export async function POST() {
  const { error: authError, status } = await requireAdmin();
  if (authError) return NextResponse.json({ error: authError }, { status });

  if (!isPushConfigured()) {
    return NextResponse.json(
      { error: "Push is not configured. VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are missing." },
      { status: 503 }
    );
  }

  const { sent, removed } = await sendAdminPush({
    title: "Test notification",
    body: "Push is working. Real signups will look like this.",
    url: "/admin/users",
    tag: "blot-admin-test",
  });

  // sent: 0 with no error is the confusing case worth naming — the keys are
  // present and nothing threw, there is simply no device registered.
  if (sent === 0) {
    return NextResponse.json(
      { error: "No device is registered. Turn notifications on first." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, sent, removed });
}
