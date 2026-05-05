/**
 * Detect whether a URL is a Shopify storefront. Two signals, low cost, no auth:
 *   1. GET ${url}/products.json — Shopify exposes this publicly on every store.
 *      A 200 with { products: [...] } is definitive.
 *   2. Fallback: HEAD the homepage and check `x-shopify-stage` header, or
 *      GET the HTML and look for `cdn.shopify.com`.
 *
 * Used by IntakeBrandEconomicsCard to decide whether to surface the
 * "Connect Shopify" prompt when the user has no integration but their site
 * is built on Shopify.
 */
import { NextResponse } from "next/server";

function normalizeUrl(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

async function probeProductsJson(origin) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`${origin}/products.json?limit=1`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: ctrl.signal,
      redirect: "follow",
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) return false;
    const data = await res.json().catch(() => null);
    return data && Array.isArray(data.products);
  } catch {
    clearTimeout(timer);
    return false;
  }
}

async function probeHomepage(origin) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(origin, { signal: ctrl.signal, redirect: "follow" });
    clearTimeout(timer);
    if (res.headers.get("x-shopify-stage")) return true;
    if (res.headers.get("powered-by-shopify")) return true;
    const html = await res.text();
    return html.includes("cdn.shopify.com") || html.includes("shopify-features");
  } catch {
    clearTimeout(timer);
    return false;
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const origin = normalizeUrl(body?.url);
    if (!origin) {
      return NextResponse.json({ isShopify: false, reason: "invalid_url" });
    }

    if (await probeProductsJson(origin)) {
      return NextResponse.json({ isShopify: true, source: "products_json", origin });
    }
    if (await probeHomepage(origin)) {
      return NextResponse.json({ isShopify: true, source: "homepage_signal", origin });
    }
    return NextResponse.json({ isShopify: false, origin });
  } catch (err) {
    return NextResponse.json({ isShopify: false, reason: "probe_error" });
  }
}
