import { NextResponse } from "next/server";
// ⚠️ SHARED WITH /start's step one, which asks the same question so a returning
// user is sent to log in rather than walked through onboarding again. One
// definition of "this account exists" — see lib/auth/accountExists.js.
import { accountExists } from "@/lib/auth/accountExists";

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
    return NextResponse.json(await accountExists(email));
  } catch {
    return NextResponse.json({ exists: false, provider: null }, { status: 500 });
  }
}
