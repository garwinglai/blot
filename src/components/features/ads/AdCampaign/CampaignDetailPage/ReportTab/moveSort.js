// The board is one ranked list: Blot rates every card's importance each analysis, so the owner
// always sees what to handle first. "Newest" falls back to when the card was raised. Priority is
// authoritative; created_at only breaks ties (and drives the Newest sort).
const rankOf = (x) => (Number.isFinite(x.priority_rank) ? x.priority_rank : Infinity);
const timeOf = (x) => new Date(x.created_at || 0).getTime();

export const SORTERS = {
  important: (a, b) => rankOf(a) - rankOf(b) || timeOf(b) - timeOf(a),
  newest: (a, b) => timeOf(b) - timeOf(a),
};

export const SORT_OPTIONS = [
  { key: "important", label: "Most important" },
  { key: "newest", label: "Newest" },
];

/**
 * Collapse linked moves into one board entry each.
 *
 * A group's slot in the ranking is its BEST member's rank, not an average or the lead's:
 * the decision is as urgent as the most urgent thing in it, and burying a group behind a
 * lone card because its second step ranked 7th would misstate what to do first.
 *
 * A group of one renders as a plain card. A member can be dismissed or cleared after creation,
 * and a linked card listing one step makes no sense on screen.
 */
export function groupMoves(executable) {
  const groups = new Map();
  const out = [];
  for (const a of executable) {
    const g = a.signal_data?.group_id;
    if (!g) { out.push({ _type: "move", data: a }); continue; }
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(a);
  }
  for (const [id, members] of groups) {
    if (members.length < 2) { out.push({ _type: "move", data: members[0] }); continue; }
    out.push({
      _type: "linked",
      id,
      members,
      // The sort reads `data`, so hand it the member that ranks best.
      data: members.reduce((best, m) => (rankOf(m) < rankOf(best) ? m : best), members[0]),
    });
  }
  return out;
}
