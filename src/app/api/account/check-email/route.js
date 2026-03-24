import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";

// In-memory IP rate limiter: 5 requests per 60 seconds per IP
const ipHits = new Map();
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;

function isRateLimited(ip) {
  const now = Date.now();
  const hits = ipHits.get(ip) || [];
  const recent = hits.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) return true;
  recent.push(now);
  ipHits.set(ip, recent);
  // Cleanup stale IPs every 1000 entries
  if (ipHits.size > 1000) {
    for (const [key, val] of ipHits) {
      if (val.every((t) => now - t > RATE_WINDOW_MS)) ipHits.delete(key);
    }
  }
  return false;
}

export async function POST(req) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ error: "Email required" }, { status: 400 });
    }

    const admin = createAdminClient();
    const normalizedEmail = email.toLowerCase();

    // Check auth.users for the email and provider info
    const { data } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1,
      filter: normalizedEmail,
    });

    const user = data?.users?.find(
      (u) => u.email?.toLowerCase() === normalizedEmail
    );

    if (user) {
      const isOAuth = user.identities?.some((id) => id.provider === "google");
      return NextResponse.json({
        exists: true,
        provider: isOAuth ? "google" : "email",
      });
    }

    // Fallback: check user_profiles in case auth.users doesn't match
    const { data: profile } = await admin
      .from("user_profiles")
      .select("email")
      .ilike("email", normalizedEmail)
      .maybeSingle();

    if (profile) {
      return NextResponse.json({ exists: true, provider: "email" });
    }

    return NextResponse.json({ exists: false, provider: null });
  } catch {
    return NextResponse.json({ exists: false, provider: null }, { status: 500 });
  }
}
