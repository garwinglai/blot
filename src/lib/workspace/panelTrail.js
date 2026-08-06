/**
 * The panel back/forward trail — browser semantics for the workspace panels.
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

// How many steps we keep per direction. Deep enough to cover a real session of
// poking around, shallow enough that a stack can't grow unbounded.
export const MAX_TRAIL = 20;

export const EMPTY_TRAIL = { back: [], forward: [], current: null };

/**
 * Identity of a place the user can be. Only the keys that change WHAT you're
 * looking at count — campaignName and fromChecklist are decoration, so two opens
 * that differ only there are the same place and must not stack a no-op step.
 */
export function entryKey(panel, data) {
  return [
    panel,
    data?.campaignId || "",
    data?.planId || "",
    data?.tab || "",
    data?.section || "",
  ].join("|");
}

const samePlace = (a, b) =>
  !!a && !!b && entryKey(a.panel, a.data) === entryKey(b.panel, b.data);

/**
 * A deliberate move to a place — a sidebar click, a chat card, a deep link.
 * Stacks where the user was and drops the forward branch, which is no longer
 * reachable once they strike off somewhere new.
 */
export function visit(trail, entry, max = MAX_TRAIL) {
  const { back, current } = trail;
  const stacks = current && !samePlace(current, entry);
  return {
    back: stacks ? [...back, current].slice(-max) : back,
    forward: [],
    current: entry,
  };
}

/**
 * Land on a place without recording it as a move — a URL restore on mount, or
 * replaying a step that back/forward already accounted for.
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

/** Closing the panel ends the trail — the next open starts a fresh walk. */
export function clearTrail() {
  return EMPTY_TRAIL;
}

export const peekBack = (trail) => trail.back[trail.back.length - 1] || null;
export const peekForward = (trail) => trail.forward[trail.forward.length - 1] || null;
