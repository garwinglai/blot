/**
 * Meta city search.
 * GET /api/meta/city-search?q=atlanta — typeahead options for the Region
 * picker's Cities option. Read-only; returns [] for a blank query.
 *
 * ⚠️ A MISSING META CONNECTION IS NOT AN ERROR HERE, and no longer even costs
 * suggestions. Geo lookup is public reference data, so searchCities falls back to
 * the app's own token — a user who has not connected an ad account still gets real
 * cities with real keys. Only if the app token is missing too does this degrade to
 * an empty list, and even then the picker accepts a typed name, because failing
 * hard would put a business back where this whole change started: unable to say
 * where it operates.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { searchCities } from "@/services/meta/geo/searchCities";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const country = (searchParams.get("country") || "US").toUpperCase();
    if (!q) return NextResponse.json({ cities: [] });

    // The user's token when there is one, the app token when there isn't —
    // searchCities decides. `connected` reports whether suggestions are actually
    // available, which is what the picker needs to know, not whether an ad
    // account happens to be linked.
    let userToken = null;
    try {
      const { integration } = await getMetaIntegration();
      userToken = integration?.access_token || null;
    } catch {
      userToken = null;
    }

    const cities = await searchCities(userToken, q, country);
    return NextResponse.json({ cities, connected: cities.length > 0 || !!userToken });
  } catch (err) {
    console.error("[city-search] error:", err);
    return NextResponse.json({ error: "City search failed" }, { status: 500 });
  }
}
