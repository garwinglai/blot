/**
 * The workspace back/forward trail — browser semantics for everything the owner
 * can do, not just for which panel is open.
 *
 * State is one object so the three parts can never drift:
 *   { back: [...oldest→newest], forward: [...oldest→newest], current }
 *
 * `current` is NOT in either stack, so a step always lands somewhere different
 * from where the user is. The rules match a browser's:
 *   - visiting a new place pushes the old one onto back, and ABANDONS forward
 *   - back moves current onto forward; forward moves it back onto back
 *   - both stacks accumulate, so a long walk stays walkable in either direction
 *
 * Pure on purpose: this is the part with real edge cases, and it's the part a
 * React context can't be tested through here.
 */

/**
 * A PLACE is everywhere the owner can be, in four parts:
 *
 *   { panel, data, convId, view }
 *
 *   panel   — which panel is open, or null for "chat only, panel closed"
 *   data    — that panel's panelData (campaign id, tab, section, …)
 *   convId  — which conversation the chat is on
 *   view    — the panel's own committed view: a small flat object of choices
 *             the panel itself owns and the URL never holds, e.g. the Ad
 *             Library's search term, mode, format and sort.
 *
 * ⚠️ `view` IS WHY A SECOND SEARCH IS A SECOND PLACE. Without it a place was
 * panel + panelData, and everything a panel does to itself — searching, sorting,
 * filtering — was invisible: two different searches of Competitor ads were
 * literally the same place, so `visit` correctly declined to stack a step and
 * Back skipped straight past them. Panels publish a view through the workspace's
 * recordView/landView; nothing here knows or cares what is in one.
 */
export const EMPTY_PLACE = { panel: null, data: {}, convId: null, view: null };

// How many steps we keep per direction. Deep enough to cover a real session of
// poking around, shallow enough that a stack can't grow unbounded.
export const MAX_TRAIL = 20;

export const EMPTY_TRAIL = { back: [], forward: [], current: null };

/**
 * A view's identity. Sorted, so two views built in a different key order are one
 * place; empty values dropped, so a panel that grows a new view key does not
 * make every place recorded before it look different.
 */
function viewKey(view) {
  if (!view) return "";
  return Object.keys(view)
    .sort()
    // ⚠️ `label` IS THE ONE KEY THAT IS NOT IDENTITY. It is the words the dock
    // puts on the button, derived from the values beside it — counting it would
    // let a copy change fragment every place recorded before it into a new one.
    .filter((k) => k !== "label")
    .filter((k) => view[k] !== null && view[k] !== undefined && view[k] !== "")
    .map((k) => `${k}=${view[k]}`)
    .join(",");
}

/**
 * Identity of a place the owner can be. Only the parts that change WHAT they are
 * looking at count — campaignName and fromChecklist are decoration, so two opens
 * that differ only there are the same place and must not stack a no-op step.
 *
 * ⚠️ EVERY REPLAYABLE panelData KEY HAS TO BE LISTED. A key that is missing here
 * is a move the trail cannot see: `listTab` and `auditId` were both absent, so
 * switching Campaigns between On Meta and Drafts, or opening a second landing
 * page read, silently recorded nothing and Back walked past them.
 */
export function placeKey(place) {
  const d = place?.data || {};
  return [
    place?.convId || "",
    place?.panel || "",
    subjectKey(place),
    d.tab || "",
    d.section || "",
    viewKey(place?.view),
  ].join("|");
}

/**
 * WHAT the panel is pointed at — the campaign, draft, page read or list — with
 * no part of WHERE INSIDE IT the owner is standing. Two jobs need exactly this
 * line drawn, and both get it wrong if `tab` is counted:
 *
 *   - the dock's wording, which must say "that campaign" for a step that leaves
 *     the campaign and "Ad sets" for one that stays inside it;
 *   - whether a panel's own `view` survives. A campaign writes its tab to the
 *     URL, which lands back in panelData, so counting `tab` here would read
 *     every tab click as a different subject and throw the view away — the very
 *     thing that made Back walk out of a campaign instead of through it.
 *
 * `tab` and `section` stay in placeKey above: they are still two different
 * places, just two places with the same subject.
 */
export function subjectKey(place) {
  const d = place?.data || {};
  return [
    d.campaignId || "",
    d.planId || "",
    d.listTab || "",
    d.auditId || "",
    d.draftView ? "draft" : "",
  ].join("~");
}

const samePlace = (a, b) => !!a && !!b && placeKey(a) === placeKey(b);

/**
 * A deliberate move to a place — a sidebar click, a chat card, a submitted
 * search, a chat switch. Stacks where the user was and drops the forward branch,
 * which is no longer reachable once they strike off somewhere new.
 */
export function visit(trail, entry, max = MAX_TRAIL) {
  const { back, current } = trail;
  const stacks = current && !samePlace(current, entry);
  return {
    back: stacks ? [...back, current].slice(-max) : back,
    forward: stacks ? [] : trail.forward,
    current: entry,
  };
}

/**
 * Land on a place without recording it as a move — a URL restore on mount, a
 * panel settling into its own opening state, or replaying a step that
 * back/forward already accounted for.
 */
export function land(trail, entry) {
  return { ...trail, current: entry };
}

/**
 * Step back one place. Returns null when there's nowhere to go, so callers can
 * bail without touching anything.
 * @returns {{ trail: object, entry: object }|null}
 */
export function stepBack(trail, max = MAX_TRAIL) {
  const entry = trail.back[trail.back.length - 1];
  if (!entry) return null;
  return {
    entry,
    trail: {
      back: trail.back.slice(0, -1),
      forward: trail.current
        ? [...trail.forward, trail.current].slice(-max)
        : trail.forward,
      current: entry,
    },
  };
}

/** Step forward one place. Mirror image of stepBack. */
export function stepForward(trail, max = MAX_TRAIL) {
  const entry = trail.forward[trail.forward.length - 1];
  if (!entry) return null;
  return {
    entry,
    trail: {
      back: trail.current ? [...trail.back, trail.current].slice(-max) : trail.back,
      forward: trail.forward.slice(0, -1),
      current: entry,
    },
  };
}

/**
 * Wipe the trail.
 *
 * ⚠️ CLOSING A PANEL IS NO LONGER ONE OF THE THINGS THAT DOES THIS. The trail
 * covers the whole workspace now, including which chat is open, so a closed
 * panel is a place like any other — ending the walk there would throw away the
 * chat history behind it. Signing out and switching accounts are what this is
 * for.
 */
export function clearTrail() {
  return EMPTY_TRAIL;
}

export const peekBack = (trail) => trail.back[trail.back.length - 1] || null;
export const peekForward = (trail) => trail.forward[trail.forward.length - 1] || null;
