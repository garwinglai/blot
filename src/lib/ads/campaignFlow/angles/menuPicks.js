/**
 * Written ads as numbered concepts, the shape the build and the checks read.
 *
 * ⚠️ NO PICKER ANY MORE (owner call 2026-10-28). The angles are talked through in chat and the
 * owner's choice is recorded by choose_campaign_angles, so the menu's verbs, reply reader and
 * "more" merge are gone. What stays is shared by every road that writes ads. Pure.
 */

/** A v2 concept's whole-ad fields (creative/v2), carried onto the record untouched; {} on the old road. */
const v2Fields = (c) => (c?.design ? { design: c.design, draft: c.draft || null } : {});

/**
 * Every option's concepts, flat and numbered 1, 2, 3 in the options' own order (owner call
 * 2026-09-29: plain numbers, not "1a, 2b"). The ids are the ones the build reads.
 */
export function menuConcepts(options) {
  let n = 0;
  return (options || []).flatMap((option, i) => (option?.concepts || []).map((c) => ({
    angle: option.label, hook: c.hook, idea: c.idea, tags: c.tags || null, id: String(++n), angle_index: i, ...v2Fields(c),
  })));
}

/**
 * An idea the owner gave in their own words, as a concept. Only their words are known: the
 * build writes its angle, hook and tags (see ownerIdeasSchema), because inventing them here
 * would put words in the owner's mouth before they have seen them.
 */
export const ideaConcepts = (ideas) => (ideas || []).map((idea, i) => ({
  id: `o${i + 1}`, angle: null, hook: null, idea: idea.slice(0, 300), tags: null, angle_index: 99, from_owner: true, needs_writing: true,
}));
