import { getAuthUser } from "@/lib/utils/withAuth";
import { NextResponse } from "next/server";

const OG_TAGS = {
  title: /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
  description: /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
  image: /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
};
// Also match reversed attribute order (content before property)
const OG_TAGS_REV = {
  title: /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
  description: /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i,
  image: /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
};
const TITLE_TAG = /<title[^>]*>([^<]+)<\/title>/i;
const FAVICON_RE = /<link[^>]+rel=["'](?:shortcut )?icon["'][^>]+href=["']([^"']+)["']/i;

function extractOg(html) {
  const get = (key) => OG_TAGS[key]?.exec(html)?.[1] || OG_TAGS_REV[key]?.exec(html)?.[1] || null;
  return {
    title: get("title") || TITLE_TAG.exec(html)?.[1]?.trim() || null,
    description: get("description"),
    image: get("image"),
    favicon: FAVICON_RE.exec(html)?.[1] || null,
  };
}

export async function POST(request) {
  const { error } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { url } = await request.json();
  if (!url) return NextResponse.json({ valid: false, error: "No URL provided" });

  try {
    const parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return NextResponse.json({ valid: false, error: "Invalid protocol" });
    }

    const res = await fetch(parsed.href, {
      headers: { "User-Agent": "Blot/1.0 (URL Preview)" },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return NextResponse.json({ valid: false, error: `HTTP ${res.status}` });

    const html = await res.text();
    const og = extractOg(html);

    // Resolve relative image/favicon URLs
    if (og.image && !og.image.startsWith("http")) og.image = new URL(og.image, parsed.origin).href;
    if (og.favicon && !og.favicon.startsWith("http")) og.favicon = new URL(og.favicon, parsed.origin).href;
    if (!og.favicon) og.favicon = `${parsed.origin}/favicon.ico`;

    return NextResponse.json({ valid: true, url: parsed.href, ...og });
  } catch (e) {
    return NextResponse.json({ valid: false, error: "Could not reach this URL" });
  }
}
