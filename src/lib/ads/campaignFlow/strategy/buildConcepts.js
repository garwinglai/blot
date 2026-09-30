/**
 * Every ad the build writes, in order: the owner's own shared ads first, then the concepts
 * chosen from the picker (their typed ideas included). One list, so the [CONCEPTS] block the
 * build reads and the ads it records can never disagree about what is being built. Pure.
 */
import { readConceptsRecord, chosenConcepts } from "../concepts/conceptsRecord";
import { readOwnAdsRecord } from "../ownAds/ownAdsRecord";
import { ownAdConcepts } from "../ownAds/ownAdConcepts";
import { readResearch } from "../research/researchRecord";

export function conceptsToBuild({ concepts = null, ownAds = null, research = null } = {}) {
  return [...ownAdConcepts(ownAds, research), ...chosenConcepts(concepts)];
}

export function buildConcepts(conversation, productId) {
  return conceptsToBuild({
    concepts: readConceptsRecord(conversation, { productId }),
    ownAds: readOwnAdsRecord(conversation, { productId }),
    research: readResearch(conversation, { productId }),
  });
}
