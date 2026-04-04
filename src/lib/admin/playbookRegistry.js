import { PLAYBOOK_META as adIntent } from "@/playbooks/adIntentPlaybook";
import { PLAYBOOK_META as awareness } from "@/playbooks/awarenessDirectionPlaybook";
import { PLAYBOOK_META as budgetAdequacy } from "@/playbooks/budgetAdequacyPlaybook";
import { PLAYBOOK_META as budgetStrategy } from "@/playbooks/budgetStrategyPlaybook";
import { PLAYBOOK_META as campaignStrategy } from "@/playbooks/campaignStrategyPlaybooks";
import { PLAYBOOK_META as campaignStructure } from "@/playbooks/campaignStructurePlaybook";
import { PLAYBOOK_META as creativeDirection } from "@/playbooks/creativeDirectionPlaybook";
import { PLAYBOOK_META as creativeFatigue } from "@/playbooks/creativeFatiguePlaybook";
import { PLAYBOOK_META as creativePlacement } from "@/playbooks/creativePlacementPlaybook";
import { PLAYBOOK_META as creativePlaybooks } from "@/playbooks/creativePlaybooks";
import { PLAYBOOK_META as education } from "@/playbooks/educationPlaybook";
import { PLAYBOOK_META as funnelBenchmark } from "@/playbooks/funnelBenchmarkPlaybook";
import { PLAYBOOK_META as funnelStrategy } from "@/playbooks/funnelStrategyPlaybook";
import { PLAYBOOK_META as goalRecommendation } from "@/playbooks/goalRecommendationPlaybook";
import { PLAYBOOK_META as hormozi } from "@/playbooks/hormoziCreativeConstraints";
import { PLAYBOOK_META as landingPage } from "@/playbooks/landingPagePlaybook";
import { PLAYBOOK_META as objectivePlacement } from "@/playbooks/objectivePlacementPlaybook";
import { PLAYBOOK_META as platformBestPractices } from "@/playbooks/platformBestPracticesPlaybook";
import { PLAYBOOK_META as productBudget } from "@/playbooks/productBudgetPlaybook";
import { PLAYBOOK_META as scaling } from "@/playbooks/scalingPlaybook";
import { PLAYBOOK_META as segmentEfficiency } from "@/playbooks/segmentEfficiencyPlaybook";
import { PLAYBOOK_META as statisticalSignificance } from "@/playbooks/statisticalSignificancePlaybook";
import { PLAYBOOK_META as strategicAdvice } from "@/playbooks/strategicAdvicePlaybook";
import { PLAYBOOK_META as testingMethodology } from "@/playbooks/testingMethodologyPlaybook";
import { BENCHMARKS } from "@/playbooks/benchmarks";

const PLAYBOOKS = [
  { slug: "ad-intent", name: "Ad Intent", file: "adIntentPlaybook.js", meta: adIntent },
  { slug: "awareness-direction", name: "Awareness Direction", file: "awarenessDirectionPlaybook.js", meta: awareness },
  { slug: "budget-adequacy", name: "Budget Adequacy", file: "budgetAdequacyPlaybook.js", meta: budgetAdequacy },
  { slug: "budget-strategy", name: "Budget Strategy", file: "budgetStrategyPlaybook.js", meta: budgetStrategy },
  { slug: "campaign-strategy", name: "Campaign Strategy", file: "campaignStrategyPlaybooks.js", meta: campaignStrategy },
  { slug: "campaign-structure", name: "Campaign Structure", file: "campaignStructurePlaybook.js", meta: campaignStructure },
  { slug: "creative-direction", name: "Creative Direction", file: "creativeDirectionPlaybook.js", meta: creativeDirection },
  { slug: "creative-fatigue", name: "Creative Fatigue", file: "creativeFatiguePlaybook.js", meta: creativeFatigue },
  { slug: "creative-placement", name: "Creative Placement", file: "creativePlacementPlaybook.js", meta: creativePlacement },
  { slug: "creative-playbooks", name: "Creative Playbooks", file: "creativePlaybooks.js", meta: creativePlaybooks },
  { slug: "education", name: "Education", file: "educationPlaybook.js", meta: education },
  { slug: "funnel-benchmark", name: "Funnel Benchmark", file: "funnelBenchmarkPlaybook.js", meta: funnelBenchmark },
  { slug: "funnel-strategy", name: "Funnel Strategy", file: "funnelStrategyPlaybook.js", meta: funnelStrategy },
  { slug: "goal-recommendation", name: "Goal Recommendation", file: "goalRecommendationPlaybook.js", meta: goalRecommendation },
  { slug: "hormozi-constraints", name: "Hormozi Creative Constraints", file: "hormoziCreativeConstraints.js", meta: hormozi },
  { slug: "landing-page", name: "Landing Page", file: "landingPagePlaybook.js", meta: landingPage },
  { slug: "objective-placement", name: "Objective & Placement", file: "objectivePlacementPlaybook.js", meta: objectivePlacement },
  { slug: "platform-best-practices", name: "Platform Best Practices", file: "platformBestPracticesPlaybook.js", meta: platformBestPractices },
  { slug: "product-budget", name: "Product Budget", file: "productBudgetPlaybook.js", meta: productBudget },
  { slug: "scaling", name: "Scaling", file: "scalingPlaybook.js", meta: scaling },
  { slug: "segment-efficiency", name: "Segment Efficiency", file: "segmentEfficiencyPlaybook.js", meta: segmentEfficiency },
  { slug: "statistical-significance", name: "Statistical Significance", file: "statisticalSignificancePlaybook.js", meta: statisticalSignificance },
  { slug: "strategic-advice", name: "Strategic Advice", file: "strategicAdvicePlaybook.js", meta: strategicAdvice },
  { slug: "testing-methodology", name: "Testing Methodology", file: "testingMethodologyPlaybook.js", meta: testingMethodology },
  {
    slug: "benchmarks",
    name: "Market Benchmarks",
    file: "benchmarks.js",
    meta: {
      lastReviewed: BENCHMARKS.lastReviewed,
      nextReviewDue: BENCHMARKS.nextReviewDue,
      sources: [
        { name: "WordStream 2025", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", accessed: "2026-04-03" },
        { name: "Triple Whale 2025", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", accessed: "2026-04-03" },
      ],
      valuesToVerify: ["DEFAULT_CPC_CENTS", "DEFAULT_CPL_CENTS", "DEFAULT_PURCHASE_CPA_CENTS"],
    },
  },
];

function computeStatus(nextReviewDue) {
  const now = new Date();
  const due = new Date(nextReviewDue);
  const daysUntil = Math.ceil((due - now) / (1000 * 60 * 60 * 24));
  if (daysUntil < 0) return { status: "overdue", daysUntilReview: daysUntil, isOverdue: true };
  if (daysUntil <= 30) return { status: "due-soon", daysUntilReview: daysUntil, isOverdue: false };
  return { status: "current", daysUntilReview: daysUntil, isOverdue: false };
}

export function getAllPlaybooks() {
  return PLAYBOOKS.map((p) => ({ ...p, ...computeStatus(p.meta.nextReviewDue) }))
    .sort((a, b) => a.daysUntilReview - b.daysUntilReview);
}

export function getPlaybook(slug) {
  const p = PLAYBOOKS.find((p) => p.slug === slug);
  if (!p) return null;
  return { ...p, ...computeStatus(p.meta.nextReviewDue) };
}

export function getPlaybookSlugs() {
  return PLAYBOOKS.map((p) => ({ slug: p.slug, name: p.name }));
}
