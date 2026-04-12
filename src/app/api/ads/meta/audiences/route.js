/**
 * Custom Audiences API
 * POST /api/ads/meta/audiences — upload customer list, create custom audience
 * GET  /api/ads/meta/audiences/[id] — check audience match count (polling)
 *
 * Accepts CSV rows as pre-parsed JSON (hashing happens server-side).
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { createAudienceFromList, getAudienceDetails } from "@/services/meta/customAudiences";
import crypto from "crypto";

/** SHA256 hash a value per Meta's requirements: lowercase, trim, then hash. */
function hashValue(value) {
  if (!value) return null;
  const normalized = String(value).toLowerCase().trim();
  if (!normalized) return null;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * Parse CSV rows into hashed data for Meta.
 * Expects array of objects with optional email and phone fields.
 * @param {Array<{email?: string, phone?: string}>} rows
 * @returns {string[][]} Hashed rows for Meta upload
 */
function hashCustomerRows(rows) {
  const hashed = [];
  for (const row of rows) {
    const email = hashValue(row.email);
    if (!email) continue; // email is required minimum
    const phone = hashValue(row.phone);
    hashed.push(phone ? [email, phone] : [email]);
  }
  return hashed;
}

export async function POST(request) {
  try {
    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const body = await request.json();
    const { customers, name } = body;

    if (!customers?.length) {
      return NextResponse.json({ error: "No customer data provided" }, { status: 400 });
    }

    const hashedRows = hashCustomerRows(customers);
    if (hashedRows.length === 0) {
      return NextResponse.json({ error: "No valid email addresses found in data" }, { status: 400 });
    }

    const result = await createAudienceFromList({
      accessToken: integration.access_token,
      adAccountId: integration.ad_account_id,
      name: name || "Customer List",
      hashedRows,
    });

    return NextResponse.json({
      audienceId: result.audienceId,
      numReceived: result.numReceived,
      numInvalid: result.numInvalid,
      totalRows: customers.length,
      hashedRows: hashedRows.length,
    });
  } catch (err) {
    console.error("[Audiences Route] Upload error:", err);
    return NextResponse.json({ error: "Failed to create audience" }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const { searchParams } = new URL(request.url);
    const audienceId = searchParams.get("audienceId");
    if (!audienceId) {
      return NextResponse.json({ error: "audienceId required" }, { status: 400 });
    }

    const details = await getAudienceDetails(integration.access_token, audienceId);
    return NextResponse.json(details);
  } catch (err) {
    console.error("[Audiences Route] Details error:", err);
    return NextResponse.json({ error: "Failed to fetch audience details" }, { status: 500 });
  }
}
