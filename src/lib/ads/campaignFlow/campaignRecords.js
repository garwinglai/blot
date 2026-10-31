/**
 * Everything a campaign turn saved, read and moved as ONE thing.
 *
 * ⚠️ THIS EXISTS BECAUSE HAND-THREADING THEM FAILS SILENTLY, AND IT DID. Each record used
 * to be its own variable, read on its own line, reassigned on its own line after the flow
 * step, and named again in each of `hasCampaignIntent`, `resolveCampaignPhase`,
 * `phaseSettings` and `renderCampaignTail`. Six places per record, every one of them a
 * plain object key.
 *
 * Live 2026-09-19: the angles record was added and three of its six lines were missed. No
 * error, no failing test — the `[ADS]` block simply never rendered, so Blot rewrote the
 * whole ad set on every turn and the owner was approving something different each time.
 * A dropped record reads as `undefined`, which every consumer treats as "nothing saved
 * yet", which is indistinguishable from a fresh conversation.
 *
 * So there is one reader and one merge. Adding a record is a line in `readCampaignRecords`
 * and a key on what `advanceCampaignFlow` returns; there is no transit to drop it in. Pure
 * apart from the reads, which are pure functions of the conversation row.
 */
import { readOfferRecord } from "./offer/offerRecord";
import { readProductCheck } from "./research/productCheck";
import { readResearch } from "./research/researchRecord";
import { readAnglePickRecord } from "./angles/anglePickRecord";
import { readConceptsRecord } from "./concepts/conceptsRecord";
import { readImagesRecord } from "./images/imagesRecord";
import { readOwnAdsRecord } from "./ownAds/ownAdsRecord";
import { readStrategyRecord } from "./strategy/strategyRecord";
import { readSetupDraft } from "./setup/setupDraft";

/**
 * ⚠️ THE ONE LIST. `advanceCampaignFlow` returns these exact keys and the consumers take
 * them by these exact names, which is what lets both sides be a spread instead of a
 * hand-written argument list. `campaignRecords.test.js` holds the three in agreement.
 */
export const CAMPAIGN_RECORD_KEYS = Object.freeze(["setupDraft", "productCheck", "research", "offer", "ownAds", "anglePick", "concepts", "images", "strategy"]);

/** Everything saved for this product's campaign, or nulls. */
export function readCampaignRecords(conversation, { productId } = {}) {
  return {
    setupDraft: readSetupDraft(conversation, { productId }),
    productCheck: readProductCheck(conversation, { productId }),
    research: readResearch(conversation, { productId }),
    offer: readOfferRecord(conversation, { productId }),
    ownAds: readOwnAdsRecord(conversation, { productId }),
    anglePick: readAnglePickRecord(conversation, { productId }),
    concepts: readConceptsRecord(conversation, { productId }),
    images: readImagesRecord(conversation, { productId }),
    strategy: readStrategyRecord(conversation, { productId }),
  };
}

/**
 * Has anything been saved for this campaign yet?
 *
 * ⚠️ READ IT BEFORE THE TURN'S WORK RUNS, NEVER AFTER. `advanceCampaignFlow` writes the
 * product check and the research on the very turn the owner asks for a campaign, so read
 * afterwards this is false on the one turn it exists to identify. It answers "is this the
 * first thing Blot will say about this campaign", which is what the opening line is owed
 * to — see openingBrief.
 */
export const noCampaignRecordsYet = (records) => !CAMPAIGN_RECORD_KEYS.some((k) => records?.[k]);

/**
 * What this turn's work moved, over what was already saved.
 *
 * `??` and not `||`: a step that returns `null` for a record it did not touch must keep
 * the saved one, and only a real object replaces it.
 */
export function mergeCampaignRecords(records, flowStep) {
  const merged = { ...records };
  for (const key of CAMPAIGN_RECORD_KEYS) merged[key] = flowStep?.[key] ?? records?.[key] ?? null;
  return merged;
}
