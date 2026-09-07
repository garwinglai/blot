// Every industry's template briefs, flattened and checked.
//
// ⚠️ THE CHECKS RUN AT IMPORT, BEFORE ANYTHING IS PAID FOR. Each template is one
// LLM call and one $0.15 image call, so a typo in a register string is not a bug
// that shows up in a log — it is a frame that quietly loses its shot assignment,
// comes back as a generic photograph, and looks fine until someone compares it to
// the label on its own card. Validating up front costs nothing and a bad batch
// costs real money.
//
// To add an industry: write scripts/template-briefs/<industry>.mjs following
// home-living.mjs (product) or home-services.mjs (service), and add it below.

import { SHOT_LABELS, FORBIDDEN_REGISTERS } from "./shots.mjs";
import { FASHION_APPAREL } from "./fashion-apparel.mjs";
import { BEAUTY_PERSONAL_CARE } from "./beauty-personal-care.mjs";
import { HEALTH_WELLNESS } from "./health-wellness.mjs";
import { FOOD_BEVERAGE } from "./food-beverage.mjs";
import { HOME_LIVING } from "./home-living.mjs";
import { FITNESS_SPORTS_EQUIPMENT } from "./fitness-sports-equipment.mjs";
import { HOME_SERVICES } from "./home-services.mjs";
import { BEAUTY_WELLNESS_SERVICES } from "./beauty-wellness-services.mjs";
import { HEALTH_SERVICES } from "./health-services.mjs";
import { FITNESS_STUDIOS_GYMS } from "./fitness-studios-gyms.mjs";
import { PROFESSIONAL_SERVICES } from "./professional-services.mjs";
import { TECHNOLOGY_SAAS } from "./technology-saas.mjs";

// ⚠️ THIS ORDER IS THE CHIP ORDER, and it is grouped rather than alphabetical.
// Six product categories, then five service, then software. Half the avatar runs
// a service business and assumes an ads tool means ecommerce
// (project_blot_avatar), so the service block has to be visible without
// scrolling the chip row rather than scattered through an A-to-Z.
export const INDUSTRY_BRIEFS = [
  FASHION_APPAREL,
  BEAUTY_PERSONAL_CARE,
  HEALTH_WELLNESS,
  FOOD_BEVERAGE,
  HOME_LIVING,
  FITNESS_SPORTS_EQUIPMENT,
  HOME_SERVICES,
  BEAUTY_WELLNESS_SERVICES,
  HEALTH_SERVICES,
  FITNESS_STUDIOS_GYMS,
  PROFESSIONAL_SERVICES,
  TECHNOLOGY_SAAS,
];

const ASPECTS = new Set(["1:1", "4:5"]);

/** Every template, flattened, with its cast and industry resolved onto it. */
export const TEMPLATES = INDUSTRY_BRIEFS.flatMap((ind) =>
  ind.templates.map((t) => ({
    ...t,
    industry: ind.industry,
    industryLabel: ind.label,
    businessType: ind.businessType,
    ...ind.casts[t.cast],
  })),
);

const problems = [];
const seen = new Set();

for (const ind of INDUSTRY_BRIEFS) {
  for (const t of ind.templates) {
    const at = `${ind.industry}/${t.id}`;
    if (seen.has(t.id)) problems.push(`${at}: duplicate id`);
    seen.add(t.id);
    if (!ind.casts[t.cast]) problems.push(`${at}: unknown cast "${t.cast}"`);
    if (!ASPECTS.has(t.aspect)) problems.push(`${at}: aspect must be 1:1 or 4:5, got "${t.aspect}"`);
    if (FORBIDDEN_REGISTERS.has(t.register)) {
      problems.push(`${at}: register "${t.register}" invents evidence — see FORBIDDEN_REGISTERS`);
    } else if (!SHOT_LABELS[t.register]) {
      // ⚠️ THE COMMONEST REAL FAILURE, AND IT IS SILENT WITHOUT THIS. `register`
      // is passed to artDirectAd as a free string, so "payoff-in-use" or "big
      // type on brand color" is not rejected anywhere downstream — it just stops
      // matching a menu entry and the shot assignment evaporates.
      problems.push(`${at}: register "${t.register}" is not in SHOT_LABELS (typo, or add it)`);
    }
    if (!t.alt) problems.push(`${at}: missing alt text`);
    if (!t.headline) problems.push(`${at}: missing headline`);
  }
}

if (problems.length) {
  throw new Error(`template briefs are invalid:\n  ${problems.join("\n  ")}`);
}

export { SHOT_LABELS };
