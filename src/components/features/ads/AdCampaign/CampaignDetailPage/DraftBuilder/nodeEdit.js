import { getAdSets, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { adSetNavLabel, buildAdName, buildAdSetName } from "@/lib/ads/plan/naming";

/**
 * Everything the tree's edit dialog needs to know about one node, read from the live
 * plan and cohort rather than captured at click time, so a rename lands on the name
 * the owner is looking at.
 *
 * `autoName` is the name Blot would give it with no override. The field starts on the
 * name as shown, and saving that same text, or clearing the field, stores no override,
 * so an ad set keeps following its audience and an ad its angle.
 */
export function describeNode(ref, { planData, creatives = [], completeness }) {
  if (!ref) return null;
  const adSets = getAdSets(planData);
  const ads = completeness?.ads || [];

  // A campaign has no automatic name to fall back to, so a blank one is not a rename.
  if (ref.kind === "campaign") {
    const name = planData?.campaign_name || "Campaign";
    return {
      kind: "campaign",
      name,
      shownName: name,
      autoName: null,
      override: null,
      canDelete: true,
      adSetCount: adSets.length,
      adCount: ads.length,
    };
  }

  if (ref.kind === "adset") {
    const adSet = adSets[ref.index];
    if (!adSet) return null;
    const inSet = ads.filter((a) => a.adSetIndex === ref.index).sort((a, b) => a.adIndex - b.adIndex);
    return {
      kind: "adset",
      index: ref.index,
      name: adSetNavLabel(adSet, ref.index, { planData }),
      ordinal: `Ad set ${ref.index + 1}`,
      shownName: buildAdSetName(adSet, { planData }),
      autoName: buildAdSetName({ ...adSet, name_override: null }, { planData }),
      override: adSet.name_override || null,
      canDelete: adSets.length > 1,
      adIndexes: inSet.map((a) => a.adIndex),
      adNames: inSet.map((a) => a.name),
    };
  }

  const creative = creatives.find((c) => c?.ad_index === ref.adIndex);
  if (!creative) return null;
  const row = ads.find((a) => a.adIndex === ref.adIndex);
  return {
    kind: "ad",
    adIndex: ref.adIndex,
    adSetIndex: row?.adSetIndex ?? getCreativeAdSetIndex(creative, planData),
    name: row?.name || buildAdName(creative, { planData }),
    shownName: buildAdName(creative, { planData }),
    autoName: buildAdName({ ...creative, name_override: null }, { planData }),
    override: creative.name_override || null,
    canDelete: true,
    adSetOptions: adSets.map((s, i) => ({ key: i, label: adSetNavLabel(s, i, { planData }) })),
  };
}

/** The override a typed name stores: none when it is blank or is the automatic name. */
export function overrideFor(typed, autoName) {
  const clean = typeof typed === "string" ? typed.trim() : "";
  return clean && clean !== autoName ? clean : null;
}

/**
 * Whether a typed name is a rename.
 *
 * ⚠️ Compared against the name AS SHOWN, normalised the same way, never the raw stored
 * override. An override that happens to equal the automatic name would otherwise count
 * as changed the moment the dialog opens, and Save would write with nothing typed.
 */
export function isRename(typed, target) {
  if (target.kind === "campaign") {
    const clean = typeof typed === "string" ? typed.trim() : "";
    return !!clean && clean !== target.shownName;
  }
  return overrideFor(typed, target.autoName) !== overrideFor(target.shownName, target.autoName);
}

/** Where the view lands once a node is deleted, or null when what is open is untouched. */
export function landingAfterDelete(node, target) {
  if (target.kind === "adset") {
    const inDeleted = (node.kind === "adset" && node.index === target.index)
      || (node.kind === "ad" && target.adIndexes.includes(node.adIndex));
    if (inDeleted) return { kind: "adset", index: Math.max(0, target.index - 1) };
    // ad_set_index shifts up past a deleted set, ad_index never does.
    if (node.kind === "adset" && node.index > target.index) return { kind: "adset", index: node.index - 1 };
    return null;
  }
  return node.kind === "ad" && node.adIndex === target.adIndex
    ? { kind: "adset", index: target.adSetIndex }
    : null;
}

// Past this many, the list stops naming ads and says how many more.
const NAMED = 3;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Every word the delete step says. Pure, so the copy is testable without a portal.
 *
 * One sentence and, when something goes with it, a short list of what. The sentence
 * names the node and says it can't be undone. The list is where the weight is: an ad
 * set's ads by name, a campaign's plan, ad sets and ads by count. Nothing else, so the
 * part that matters is not buried in reassurance.
 *
 * ⚠️ WHAT GOES WITH IT IS ALWAYS SAID. An ad set deletes its ads and a campaign deletes
 * everything in it, and the owner has to see that before the button, not after.
 */
export function deleteCopy(target) {
  const kind = target?.kind;
  if (kind === "campaign") {
    return {
      title: "Delete campaign?",
      after: " and everything in it. You can't undo this.",
      listed: [
        "Its plan",
        plural(target.adSetCount || 0, "ad set", "ad sets"),
        plural(target.adCount || 0, "ad", "ads"),
      ],
      // Three short counts read as one line, not a stack.
      inline: true,
      more: 0,
      confirm: "Delete campaign",
    };
  }
  if (kind === "adset") {
    const ads = target.adNames || [];
    return {
      title: "Delete ad set?",
      after: ads.length
        ? ` and its ${plural(ads.length, "ad", "ads")}. You can't undo this.`
        : ". You can't undo this.",
      listed: ads.slice(0, NAMED),
      more: Math.max(0, ads.length - NAMED),
      confirm: "Delete ad set",
    };
  }
  return {
    title: "Delete ad?",
    after: ". You can't undo this.",
    listed: [],
    more: 0,
    confirm: "Delete ad",
  };
}
