// Search across every guide, built FROM the guides rather than beside them.
//
// The obvious alternative is a keyword list per guide, which rots the first time
// someone edits a sentence and never tells you. Guides are static trees of
// primitives with no state, so calling the component and walking what it returns
// gives the real text, section by section: a section that exists is always
// findable, and one that gets cut can never leave a dead result behind. Same
// reasoning as GuideToc reading the rendered DOM instead of a hand-kept array.
//
// Results are per SECTION, not per guide, so a hit lands on the paragraph that
// matched instead of the top of a long page.

import { GuideSection } from "../components/GuidePrimitives";
import { GUIDES } from "./registry";

// Props that carry prose. Steps, Bullets, ActionKey and PromptCard take their
// text as arrays or named props rather than children, so walking children alone
// would miss most of a guide.
const TEXT_PROPS = ["title", "intro", "label", "caption", "good", "weak", "text"];

function collect(node, out) {
  if (node == null || typeof node === "boolean") return;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child, out));
    return;
  }
  if (typeof node !== "object") return;
  // A React element carries its text on props; an item in a Steps/ActionKey
  // array is a plain object or string and carries it on itself.
  const props = node.props || node;
  TEXT_PROPS.forEach((key) => {
    if (typeof props[key] === "string") out.push(props[key]);
  });
  collect(props.items, out);
  collect(props.children, out);
}

function sectionsIn(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((child) => sectionsIn(child, out));
    return;
  }
  if (node.type === GuideSection) {
    const text = [];
    collect(node.props.children, text);
    out.push({ id: node.props.id, title: node.props.title || "", text: text.join(" ") });
    return;
  }
  sectionsIn(node.props?.children, out);
}

// Built once, on the first search, and kept. Guides never change at runtime.
let INDEX = null;

function buildIndex() {
  return GUIDES.flatMap((guide) => {
    const tree = guide.Component();
    const intro = [];
    collect(tree.props?.title, intro);
    collect(tree.props?.intro, intro);

    const sections = [];
    sectionsIn(tree, sections);

    // The intro entry has no section id, so it opens the guide at the top.
    return [{ id: null, title: "", text: intro.join(" ") }, ...sections].map((section) => ({
      slug: guide.slug,
      nav: guide.nav,
      section: section.id,
      title: section.title,
      text: section.text,
      haystack: `${guide.nav} ${section.title} ${section.text}`.toLowerCase(),
    }));
  });
}

// A heading hit beats a body hit: someone typing "credits" wants the credits
// guide first, not the sentence in another guide that happens to mention it.
function scoreOf(entry, terms) {
  const nav = entry.nav.toLowerCase();
  const title = entry.title.toLowerCase();
  return terms.reduce(
    (total, term) => total + (nav.includes(term) ? 4 : 0) + (title.includes(term) ? 2 : 0),
    0,
  );
}

// The matched phrase with a little text either side, split so the result can
// highlight the match without the caller re-finding it.
function snippetFor(text, term) {
  const at = text.toLowerCase().indexOf(term);
  if (at < 0) return null;
  const start = Math.max(0, at - 60);
  return {
    before: (start > 0 ? "…" : "") + text.slice(start, at),
    match: text.slice(at, at + term.length),
    after: text.slice(at + term.length, at + term.length + 90),
  };
}

/**
 * Sections matching every word in the query, best first.
 * @returns {Array<{slug, nav, section, title, snippet}>}
 */
export function searchGuides(query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  if (!INDEX) INDEX = buildIndex();

  return INDEX.filter((entry) => terms.every((term) => entry.haystack.includes(term)))
    .map((entry) => ({ ...entry, score: scoreOf(entry, terms) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((entry) => ({ ...entry, snippet: snippetFor(entry.text, terms[0]) }));
}
