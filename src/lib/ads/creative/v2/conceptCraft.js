/**
 * How a v2 concept is written. It replaces CONCEPT_CRAFT for flagged users.
 *
 * ⚠️ THIS IS THE EXPERIMENT'S BRIEF, and short on purpose. Its 2026-09-29 run beat a pipeline of
 * menus, rotations and ~55 checks on angles, copy and pictures for all three business kinds, with
 * the same model on the same facts. Adding a rule here is how the old road got long: every one
 * displaced the model's own judgment. Principles only, never example lines, since a phrase
 * written here is one written without knowing what this business sells.
 *
 * ⚠️ AND IT IS NOW THE ONLY PLACE TASTE IS SAID (owner call 2026-09-30). What used to be refusals
 * (say what it is, open differently, vary the ground, show what it makes) are lines here, and the
 * model reviews its own set against them before it submits (anglePickBrief). A refusal was
 * answered the most literal way every time, which is how a whole menu came to open on one phrase.
 */
import { MAX_IMAGE_WORDS } from "./designSchema";

export const BUYER_FIRST = "GET INSIDE THE BUYER'S HEAD FIRST. Before any ad, write in `buyer_read` what they would say to a friend about the problem, in their own words, and where they are: not aware of it, feeling it, comparing options, or already know this business.";

export const CONCEPT_CRAFT_V2 = `WRITING THE ADS. Each concept is one whole ad you would bet the owner's money on.
ONE IDEA PER AD, SAID SIMPLY. Someone scrolling gives it under two seconds. An idea that needs two sentences to explain is two ads, or neither.
EACH AD IS A DIFFERENT BET: a different person, a different pain or desire, or a different level of awareness, with a different kind of picture. Meta treats ads that look alike as one ad.
THE PICTURE DOES THE WORK. It should show what this is and why they would care before they read a word: the product doing its job, a before and after, a side-by-side, a real result, a demo, or the finished thing the product makes for its buyer.
WORDS ON THE IMAGE: 0 TO ${MAX_IMAGE_WORDS}. Only what the picture cannot say by itself, and each ad's line opens its own way.
THREE LINES, THREE JOBS. The words on the image stop the scroll. The primary text above says what this is and what it does for them. The headline under it names the thing or the reason to act, and the description adds one fact the others did not. Give each ad its own copy, and repeat a line across ads only when the test is about the picture, saying so in idea.
SAY WHAT IT IS, ONCE, WHERE THE READER SEES IT. A photograph of the product or a demo of the software already shows it. Otherwise say it in this ad's own words, wherever it reads best.
PICTURES LOOK REAL OR LOOK DESIGNED. The product, people, places and a before and after of real things are photographed. Type, screens, charts and numbers are designed, and every word shown inside them is written out in picture. Props like paper documents, receipts and sticky notes read as fake, so skip them.
SOFTWARE SHOWS HOW IT WORKS. With no screenshots, design the demo yourself as a clean graphic of the product doing its job, cropped close to the one moment that matters so it reads on a phone.
THE BRAND'S COLORS ARE ACCENTS. Use them for pills, highlighted words and the buttons inside a depicted screen. Choose each ad's ground and the rest of its palette yourself, so it looks designed and the set does not all sit on one color.
USE ONLY WHAT IS TRUE. Every number, price and claim, including any drawn inside a screen or chart, comes from [RESEARCH], [OFFER] or what the owner said. Where you have no figure, make the point without one.
When [RESEARCH] shows how this product's past ads did, build on what worked with new pictures, and keep one ad on something untested.
Who the buyer is was the owner's to say, so write to that buyer.`;

/** Read last before the tool is called, so the model catches in its own set what checks used to refuse. */
export const REVIEW_THE_SET = "BEFORE YOU CALL THE TOOL, read the set the way the owner will. Would any two look or read like the same ad? Does each ad open its own way? Can a stranger tell what is sold from every one? Is every number from [RESEARCH]? Fix what you find, then call.";
