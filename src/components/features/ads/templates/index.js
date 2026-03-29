import BoldHookProduct from "./BoldHookProduct";
import SocialProofOverlay from "./SocialProofOverlay";
import SplitBeforeAfter from "./SplitBeforeAfter";
import FeatureCallout from "./FeatureCallout";
import MinimalProduct from "./MinimalProduct";
import UgcStyle from "./UgcStyle";
import StatHero from "./StatHero";
import ProblemSolution from "./ProblemSolution";

export const TEMPLATES = {
  bold_hook_product: BoldHookProduct,
  social_proof_overlay: SocialProofOverlay,
  split_before_after: SplitBeforeAfter,
  feature_callout: FeatureCallout,
  minimal_product: MinimalProduct,
  ugc_style: UgcStyle,
  stat_hero: StatHero,
  problem_solution: ProblemSolution,
};

export function getTemplate(key) {
  return TEMPLATES[key] || null;
}
