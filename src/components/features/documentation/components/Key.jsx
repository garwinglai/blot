// The @ and # keys are things you literally type, so they read as objects, not
// punctuation. Bolding them makes a sentence like "type @ to tag a product"
// parse on the first pass instead of the second.

export function Key({ children }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}

/**
 * Bold every @ and # inside a plain string. Used for titles, nav rows, and the
 * on-this-page list, which are all strings rather than JSX, so they cannot wrap
 * the symbol themselves. Prose uses <Key> directly.
 */
export function emphasizeKeys(text) {
  if (typeof text !== "string") return text;
  return text
    .split(/([@#])/)
    .map((part, i) => (part === "@" || part === "#" ? <Key key={i}>{part}</Key> : part));
}
