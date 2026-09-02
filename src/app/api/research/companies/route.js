/**
 * GET /api/research/companies?query=allbirds — advertisers matching a name.
 *
 * ⚠️ THIS EXISTS BECAUSE THE FIRST MATCH IS REGULARLY THE WRONG BRAND, so the
 * owner has to choose. Measured live: "Bloom" returns Asharq Bloomberg,
 * Bloomberg and Mike Bloomberg above anything actually called Bloom, and
 * "Allbirds" returns the real 267k-follower page beside a 32-follower "Allbirds
 * Nordic" and an unrelated page filed under Business Supply Service. Picking
 * automatically would research the wrong company and never say so.
 *
 * ⚠️ IT COSTS A CREDIT PER CALL AT THE PROVIDER, so it is gated on a real
 * account and debounced by the caller. Not metered to the owner's balance: it is
 * a lookup inside a flow whose actual charge is the run, and billing someone for
 * typing would make naming a competitor feel expensive.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { searchCompanies } from "@/services/scrapeCreators/adLibrary";

export async function GET(request) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const query = (request.nextUrl.searchParams.get("query") || "").trim();
  if (query.length < 2) return NextResponse.json({ companies: [] });

  try {
    const companies = await searchCompanies({ query, limit: 8 });
    return NextResponse.json({ companies });
  } catch (err) {
    console.error("[research/companies] failed:", err.message, { status: err?.status });
    // Never leaks the provider, the path or the status — those stay in the log.
    return NextResponse.json(
      { error: "Couldn't look that brand up right now. Try again in a moment." },
      { status: 502 },
    );
  }
}
