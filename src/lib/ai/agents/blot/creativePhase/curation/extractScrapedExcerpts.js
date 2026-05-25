/**
 * Extract usable excerpts from `branding.scraped_pages` for creative prompts.
 *
 * `scraped_pages` is a text[] in Postgres. Each entry may be a URL we know
 * about, or scraped markdown content. When it's just a URL, we can't extract
 * voice text — we surface the URL so Blot knows the brand has a published
 * landing page to reference (it's still a presence signal).
 *
 * When content is full text/markdown, we extract:
 *   - hero copy (first H1 or first short paragraph)
 *   - value props (bullet points in the first 1000 chars)
 *   - social proof (paragraphs containing "review", "rated", "loved", "trusted by")
 */

const SOCIAL_PROOF_HINTS = /\b(review|rated|loved|trusted by|customers|press|featured in|as seen in)\b/i;

export function extractScrapedExcerpts(scrapedPages) {
  if (!Array.isArray(scrapedPages) || scrapedPages.length === 0) return [];

  const out = [];
  for (const entry of scrapedPages) {
    if (typeof entry !== "string" || entry.trim().length === 0) continue;
    if (isUrlOnly(entry)) {
      out.push({ type: "url_only", text: entry.trim(), source_url: entry.trim() });
      continue;
    }
    const sourceUrl = pickUrlFromText(entry);
    const hero = extractHero(entry);
    if (hero) out.push({ type: "hero", text: hero, source_url: sourceUrl });

    const bullets = extractBullets(entry);
    for (const b of bullets) out.push({ type: "value_prop", text: b, source_url: sourceUrl });

    const proof = extractSocialProof(entry);
    for (const p of proof) out.push({ type: "social_proof", text: p, source_url: sourceUrl });
  }
  return out;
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
