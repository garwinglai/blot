/**
 * Curate the top-N product reviews to embed in creative-phase prompts.
 *
 * Real customer voice is the highest-quality voice exemplar an LLM can be
 * given — better than declared brand rules. We rank by signal strength so
 * the prompt budget is spent on the reviews that most sharpen Blot's copy.
 *
 * Ranking dimensions (weighted, additive):
 *   - rating extremity     — 5★/1★ carry more language signal than 3★
 *   - body length          — longer reviews have more usable specifics
 *   - recency              — recent reviews reflect current product reality
 *   - verified purchase    — slight bonus for authenticity
 */

const RATING_EXTREMITY_WEIGHT = 3;
const LENGTH_WEIGHT = 1 / 200;        // 200 chars ≈ 1 point
const RECENCY_HALF_LIFE_DAYS = 180;
const RECENCY_MAX_BONUS = 2;
const VERIFIED_BONUS = 0.5;

export function pickTopReviews(reviews, { maxN = 10, now = Date.now() } = {}) {
  if (!Array.isArray(reviews) || reviews.length === 0) return [];

  const scored = reviews
    .filter((r) => r && typeof r.body === "string" && r.body.trim().length > 20)
    .map((r) => ({ review: r, score: scoreReview(r, now) }));

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, maxN).map(({ review }) => ({
    rating: review.rating ?? null,
    body: review.body.trim(),
    reviewer_name: review.reviewer_name || null,
    reviewed_at: review.reviewed_at || null,
    verified: !!review.reviewer_verified,
  }));
}

function scoreReview(r, now) {
  const rating = Number.isFinite(r.rating) ? r.rating : 3;
  const extremity = Math.abs(rating - 3);
  const lengthScore = Math.min(5, (r.body?.length || 0) * LENGTH_WEIGHT);

  let recencyScore = 0;
  if (r.reviewed_at) {
    const ageMs = now - new Date(r.reviewed_at).getTime();
    if (Number.isFinite(ageMs) && ageMs >= 0) {
      const ageDays = ageMs / (1000 * 60 * 60 * 24);
      recencyScore = RECENCY_MAX_BONUS * Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
    }
  }

  return (
    extremity * RATING_EXTREMITY_WEIGHT
    + lengthScore
    + recencyScore
    + (r.reviewer_verified ? VERIFIED_BONUS : 0)
  );
}
