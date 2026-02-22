/**
 * Draft types — Phase D.
 * JSDoc types for CampaignDraft, AdSetDraft, AdDraft.
 *
 * @typedef {Object} AdDraft
 * @property {string} [id]
 * @property {string} hook
 * @property {string} headline
 * @property {string} primary_text
 * @property {string} cta
 * @property {string} [ad_set_id]
 */

/**
 * @typedef {Object} AdSetDraft
 * @property {string} [id]
 * @property {string} name
 * @property {number} budget_cents
 * @property {Object} [targeting]
 * @property {string} optimization_event
 * @property {AdDraft[]} ads
 */

/**
 * @typedef {Object} CampaignDraft
 * @property {string} id
 * @property {string} objective
 * @property {string} campaign_name
 * @property {number} budget_total_cents
 * @property {AdSetDraft[]} ad_sets
 * @property {Object} [creative_batch] - From creative_experiments
 * @property {Object} [strategy_plan]
 */
