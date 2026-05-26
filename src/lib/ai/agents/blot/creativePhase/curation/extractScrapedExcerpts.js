/**
 * Extract usable excerpts from `branding.scraped_pages` for creative prompts.
 *
 * `scraped_pages` is JSONB in Postgres — an array of `{url, markdown, fetched_at}`
 * objects. Legacy rows may still hold plain URL strings (from before the
 * markdown-persistence migration) or markdown-only strings, so this function
 * tolerates all three shapes:
 *   - {url, markdown}  → extract from markdown, attribute to url
 *   - string URL       → presence signal only ("url_only" type)
 *   - string markdown  → extract, infer url from inline href if any
 *
 * When markdown is present, we extract:
 *   - hero copy (first H1 or first short paragraph)
 *   - value props (bullet points in the first 1000 chars)
 *   - social proof (paragraphs containing "review", "rated", "loved", "trusted by")
 */

const SOCIAL_PROOF_HINTS = /\b(review|rated|loved|trusted by|customers|press|featured in|as seen in)\b/i;

export function extractScrapedExcerpts(scrapedPages) {
  if (!Array.isArray(scrapedPages) || scrapedPages.length === 0) return [];

  const out = [];
  for (const entry of scrapedPages) {
    const { text, sourceUrl } = normalizeEntry(entry);
    if (!text) {
      // No content but we have a URL — still a presence signal.
      if (sourceUrl) out.push({ type: "url_only", text: sourceUrl, source_url: sourceUrl });
      continue;
    }
    if (isUrlOnly(text)) {
      out.push({ type: "url_only", text: text.trim(), source_url: text.trim() });
      continue;
    }
    const url = sourceUrl || pickUrlFromText(text);
    const hero = extractHero(text);
    if (hero) out.push({ type: "hero", text: hero, source_url: url });

    const bullets = extractBullets(text);
    for (const b of bullets) out.push({ type: "value_prop", text: b, source_url: url });

    const proof = extractSocialProof(text);
    for (const p of proof) out.push({ type: "social_proof", text: p, source_url: url });
  }
  return out;
}

function normalizeEntry(entry) {
  if (typeof entry === "string") {
    return { text: entry.trim(), sourceUrl: null };
  }
  if (entry && typeof entry === "object") {
    const text = (entry.markdown || entry.content || entry.text || "").trim();
    const sourceUrl = entry.url || entry.source_url || null;
    return { text, sourceUrl };
  }
  return { text: "", sourceUrl: null };
}

function isUrlOnly(s) {
  const t = s.trim();
  return /^https?:\/\/\S+$/.test(t) && !t.includes("\n");
}

function pickUrlFromText(s) {
  const m = s.match(/https?:\/\/[^\s)]+/);
  return m ? m[0] : null;
}

function extractHero(text) {
  const h1 = text.match(/^#\s+(.+?)$/m);
  if (h1) return h1[1].trim();
  const firstPara = text.split(/\n\s*\n/).find((p) => p.trim().length > 0 && p.trim().length < 300);
  return firstPara ? firstPara.trim() : null;
}

function extractBullets(text) {
  const head = text.slice(0, 1500);
  return Array.from(head.matchAll(/^[-*]\s+(.+?)$/gm))
    .map((m) => m[1].trim())
    .filter((b) => b.length > 5 && b.length < 200)
    .slice(0, 8);
}

function extractSocialProof(text) {
  return text.split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20 && p.length < 400 && SOCIAL_PROOF_HINTS.test(p))
    .slice(0, 3);
}
