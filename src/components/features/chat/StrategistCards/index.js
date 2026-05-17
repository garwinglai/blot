export { default as PanelRequestCard } from "./PanelRequestCard";

// Intake card wrappers. Each wraps a Path A intake card with strategist-
// specific glue: plum-styled header (product/topic + reason), API submit
// to /api/strategist/intake-submit (saves to working_draft + per-card DB),
// then onSendMessage(trigger_message) to fire the next strategist turn.
export { default as StrategistCardShell } from "./StrategistCardShell";
export { default as StrategistProductPricingCard } from "./StrategistProductPricingCard";
export { default as StrategistIntakeProductPicker } from "./StrategistIntakeProductPicker";
export { default as StrategistIntakeMetaPixel } from "./StrategistIntakeMetaPixel";
export { default as StrategistIntakeGeo } from "./StrategistIntakeGeo";
export { default as StrategistIntakeCustomerList } from "./StrategistIntakeCustomerList";
export { default as StrategistIntakeSubNiche } from "./StrategistIntakeSubNiche";
export { default as StrategistIntakeCatalog } from "./StrategistIntakeCatalog";
export { default as StrategistBudgetScheduleCard } from "./StrategistBudgetScheduleCard";
export { default as StrategistWizardCard } from "./StrategistWizardCard";
export { default as StrategistSetupCard } from "./StrategistSetupCard";
export { default as StrategistProfitabilityCard } from "./StrategistProfitabilityCard";
export { default as StrategistFunnelCard } from "./StrategistFunnelCard";
export { default as StrategistRecommendationsCard } from "./StrategistRecommendationsCard";
