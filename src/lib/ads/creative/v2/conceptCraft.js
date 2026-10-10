/**
 * How a v2 ad is thought up. The 2026-09-29 experiment's brief, nearly word for word.
 *
 * ⚠️ THIS BRIEF BEAT THE PIPELINE, AND EVERY LINE ADDED SINCE MADE IT WORSE (owner call 2026-10-01).
 * One short creative-director brief over a plain profile of the business beat a pipeline of menus,
 * rotations and ~55 checks on angles, copy and pictures for all three business kinds. The lines
 * later grafted on (say what it is, vary the ground, show what it makes, brand colors as accents)
 * each came back as the literal answer on every ad. Principles only, never example lines: a phrase
 * written here is one written without knowing what this business sells.
 *
 * ⚠️ "WHAT IS THIS?" IS A TEST, NOT AN INSTRUCTION (owner call 2026-10-01). "Say what it is" as an
 * order came back as the same line on every ad. Point 3 asks the model to look as a stranger would,
 * names no fix and no place for it, and a product in use passes without a word added.
 *
 * ⚠️ A COMPARISON'S OTHER SIDE IS A CLAIM TOO (production 2026-10-10): a chocolate brand's ad set
 * an invented rival label (aspartame, Red 40, TBHQ) beside three of its own eight ingredients.
 * Comparative ads are legal when true and substantiated; an invented rival or a trimmed list is not.
 *
 * ⚠️ IDEAS START FROM THE BUYER, FACTS ONLY MAKE THEM TRUE. [THE CLIENT] is material, and ads built
 * off it repeat it; a scene from the buyer's life ("4am me vs 4am her") is where the best ad came
 * from, and nothing in its profile said it.
 */
import { MAX_IMAGE_WORDS } from "./designSchema";

export const CONCEPT_CRAFT_V2 = `How to think about it:
1. Get inside the buyer's head first. In buyer_read, write what they would say to a friend about the problem, in their words. Know where they are: not aware of the problem, feeling it, comparing options, or already know this business.
2. Each ad is a different bet: a different person, a different pain or desire, or a different level of awareness. Not rewordings of one idea.
3. An ad is a picture first. Someone scrolling gives it under two seconds. The picture should make them understand what this is and why they would care before they read a word. Show, don't sell: the product doing its job, a before and after, a side-by-side, a real result, a demo, the thing it makes. In a before and after or a side-by-side, both sides are shown as real as each other. A number earns the picture only when it means something to this buyer. Then look at each ad as someone who has never heard of this business: if they could not tell what is being sold from the picture, the words on it or the headline, it is not finished. A product shown in use usually says it on its own. Software and a service you cannot see often need a few words, wherever they fit best.
4. Words on the image: 0 to ${MAX_IMAGE_WORDS}. Only what the picture can't say by itself. The headline under the image and the primary text above it carry the rest. A stranger reads every word in the ad in those two seconds, the words inside a drawn screen too, so a screen shows one short exchange or one card in a few words, and the words on the image say what the screen does not.
5. Pictures either look real or look designed. A believable photograph (real people, the real product in use, real places), or a clean graphic a senior designer would make in Figma: a chat, the product's own screen, a comparison, a chart, one big number, a text thread. Paper props like receipts and sticky notes read as fake, so skip them. Each ad gets one photograph, and it is the only real picture in it, so it holds everything real the ad shows: for a board, a wall or one thing becoming many, the whole set is in that one photograph, every shot different, and for a before and after or a side-by-side of real things, both sides are in it.
6. For software, design the demo yourself as a clean graphic of how the product actually works, simple enough to read on a phone.
7. Ideas come from the buyer's life: the moment it hurts, what they tried, what they want instead. A scene, a situation or a comparison is yours to invent. [THE CLIENT] is what is true about the business: build from it and never quote it, and most ads need one fact at most. A claim about the business and every number must come from [THE CLIENT], [OFFER] or what the owner said, and keeps the meaning it has there: this business's price is never a competitor's, and a count spelled out in words is still a number. A fact about another product, line or collection is true of that one only, never of the product this campaign sells. A comparison holds its other side to the same: say about a competitor only what [THE CLIENT] says, and a list shown as this product's (its ingredients, its features) is the whole list.
8. The copy is in the buyer's words, the ones you wrote in buyer_read, not the business's. Say it the way they would say it to a friend, with full stops and commas. The ad speaks as the business. A customer speaks only in their own words from [THE CLIENT], in quotation marks.
9. Each part of the ad does its own job, and every word of it shows, since nothing runs past where Meta cuts it off. The picture stops the scroll and carries the evidence. The primary text, 125 characters at most, is the line that earns the tap, in terms this buyer cares about. The headline, 40 at most, gives the reason to act now. A part that repeats another part is wasted.
10. Every line moves the buyer toward yes. A condition, a limit, fine print, or a threshold the product misses gives them a reason to wait, so it stays out of the ad.
11. Each ad argues with its own evidence: a different fact, quote or detail from the ads beside it. Each primary text says it its own way. Six ads with one skeleton read as one ad.
12. When past ads show real results, build on what worked with new pictures, and keep one ad on something untested.`;
