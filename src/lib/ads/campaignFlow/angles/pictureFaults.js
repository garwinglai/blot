/**
 * What is wrong with a drawn frame that can be decided without judgment. Pure.
 *
 * Read off the words the art director's prompt will set (pictureWords), because an
 * instruction competing with its own context loses: telling the art director who is
 * reading was not enough on its own (live 2026-09-22, "ROAS last week: 4.1 -> This week:
 * 1.2" on a picture for a cold founder). Written as the reader's experience, not as the
 * rule that fired, because a redraw is told these and has to design against them.
 *
 * Moved to render time with the chat-side drafting pass, which no longer exists.
 */
import { pictureWords, insiderWords, foreignDomains } from "./pictureWords";
import { distinctiveTerms, carriesWhatItIs } from "./saysWhatItIs";

/** The research shape distinctiveTerms reads, from the creative context the render path has. */
export const termsFromCreativeCtx = (ctx) => distinctiveTerms({
  sections: {
    brand: { business: { name: ctx?.business?.name, description: ctx?.business?.description, value_props: ctx?.brand?.value_props || [] } },
    product: { title: ctx?.product?.title || null },
  },
});

export function pictureFaults({ prompt, overlay = null, owned = [], terms = null, siblingLines = [] }) {
  const words = pictureWords(prompt, overlay);
  const others = siblingLines.filter((t) => typeof t === "string" && t.trim().length > 12).map((t) => t.toLowerCase());
  const echoes = words.filter((w) => others.some((o) => o.includes(w.toLowerCase().replace(/[?.!]+$/, ""))));
  // A frame whose every word is a question spends the strongest surface on setup.
  const onlyAsks = words.length > 0 && words.every((w) => w.trim().endsWith("?"));
  // Skipped for a wordless frame, which is never redrawn for having no words.
  const saysNothing = words.length > 0 && terms?.size && !words.some((w) => carriesWhatItIs(w, terms));
  return [
    ...insiderWords(words).map((w) => `"${w}" is trade jargon the reader would not use`),
    ...foreignDomains(words, owned).map((w) => `"${w}" is a web address this business does not own`),
    ...echoes.map((w) => `"${w}" repeats a line another ad in this set already uses`),
    ...(onlyAsks ? ["every word in the frame was a question, so it opened and never said what is sold"] : []),
    ...(saysNothing ? ["nothing in the frame said what is being sold, so a stranger seeing only the picture learns nothing about it"] : []),
  ];
}
