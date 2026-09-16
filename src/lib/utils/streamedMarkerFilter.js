/**
 * Swap a placeholder in streamed text for what it stands for, as the text goes out.
 *
 * The model writes a short placeholder where server-rendered content belongs, and the
 * owner watches the real content arrive in its place. A chunk can end partway through
 * the placeholder, so any tail that could still become it is held until the next chunk
 * settles the question. `render` is read when the placeholder lands, so it sees
 * whatever a tool earlier in the turn saved.
 *
 * @param {string} marker
 * @param {() => string} render
 * @returns {{feed: (chunk: string) => string, flush: () => string}}
 */
export function createStreamedMarkerFilter(marker, render) {
  let held = "";

  const drain = (flush) => {
    let out = "";
    let at = held.indexOf(marker);
    while (at !== -1) {
      out += held.slice(0, at) + (render() || "");
      held = held.slice(at + marker.length);
      at = held.indexOf(marker);
    }
    let keep = 0;
    for (let k = Math.min(marker.length - 1, held.length); !flush && k > 0; k -= 1) {
      if (marker.startsWith(held.slice(-k))) { keep = k; break; }
    }
    out += held.slice(0, held.length - keep);
    held = held.slice(held.length - keep);
    return out;
  };

  return {
    feed: (chunk) => {
      held += chunk || "";
      return drain(false);
    },
    flush: () => drain(true),
  };
}

/** Several filters as one: each one's output is the next one's input. */
export function chainMarkerFilters(filters) {
  return {
    feed: (chunk) => filters.reduce((text, f) => f.feed(text), chunk || ""),
    flush: () => filters.reduce((text, f) => f.feed(text) + f.flush(), ""),
  };
}

/** The same swap on finished text. */
export const replaceMarker = (text, marker, render) => (text && text.includes(marker) ? text.split(marker).join(render() || "") : text);
