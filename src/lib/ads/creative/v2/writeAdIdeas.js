/**
 * The one ad writer: the chat's tools and the test script (creativeEval) both write ads here.
 *
 * ⚠️ ONE WRITER, SO A TEST ROUND PREDICTS A CAMPAIGN (owner call 2026-10-02). The test graded A−
 * and the dogfood B on the same brief, because the chat wrote its ads inside a 150k-token turn
 * that also held the old shot menu and the brand colors. Here the prompt is only the client, the
 * offer, what the owner asked for and the brief, and a refused set is sent back, as the chat used to.
 */
import { referenceBlock, SCREEN_LINE } from "./reference/referenceBrief";
import { CAROUSEL_BRIEF } from "./carousel/carouselIdea";
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderResearchBlock, RESEARCH_SCOPES } from "@/lib/ads/campaignFlow/prompt/renderResearchBlock";
import { renderOfferBlock } from "@/lib/ads/campaignFlow/prompt/renderOfferBlock";
import { renderAdWriterBrief } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { judgeClaims } from "@/lib/ads/creative/v3/judgeClaims";
import { anglesBlock } from "./chosenAngles";

/** The whole prompt, by job ("typed", "chat", "ideas", "menu" for the eval; see renderAdWriterBrief). Pure. */
export function adWriterPrompt({ kind = "menu", research, productTitle = null, offer = null, ownerAsked = null, reference = null, screen = false, carousel = false, angles = null, ...briefCtx }) {
  const asked = String(ownerAsked || "").trim();
  return [
    renderResearchBlock(research, { productTitle, scope: RESEARCH_SCOPES.CREATIVE, creativeV2: true }),
    renderOfferBlock(offer),
    // ⚠️ WHAT THE OWNER STATES IS CURRENT (owner dogfood 2026-11-18): told "we now have a 14 day
    // trial", the writer set the 7 days on file. Their word about their own business wins.
    asked ? `[THE OWNER ASKED] What they said in this chat about the ads, in their words: "${asked}" A fact they state here about their business (a price, a trial, an offer, a turnaround) is current and wins over [THE CLIENT].` : null,
    // An ad the owner gave to build from, and a screenshot of theirs to show (migration item 4).
    referenceBlock(reference),
    screen ? SCREEN_LINE : null,
    renderAdWriterBrief(kind, { research, ...briefCtx }),
    // A campaign ad made as a carousel: one ad, cards in swipe order (carousel/carouselIdea.js).
    carousel ? CAROUSEL_BRIEF : null,
    // The angles Blot settled with the owner in chat (chosenAngles.js).
    anglesBlock(angles),
  ].filter(Boolean).join("\n\n");
}

const REPAIRS = 2;
// What the judges take (an Opus read at medium effort), so they start only when they finish in time.
const JUDGE_MS = 45000;
// A repair's fixed cost beyond the ads it rewrites (the request, the reading of the set).
const ROUND_OVERHEAD_MS = 10000;
const NOT_JUDGED = "There was no time left to check these ads' claims against the business's facts, so read each line before it runs.";

/**
 * The ads a refused set can be fixed by rewriting alone, as positions, or null when the whole set
 * has to go back: a fault that is still there without the bad ads belongs to the set.
 */
export function adsAtFault(object, check) {
  const ads = object?.ads || [];
  const bad = ads.flatMap((ad, i) => (check({ ...object, ads: [ad] }).length ? [i] : []));
  if (!bad.length || bad.length === ads.length) return null;
  return check({ ...object, ads: ads.filter((_, i) => !bad.includes(i)) }).length ? null : bad;
}

/** The set without the ads still at fault, or null when a fault belongs to the set. Pure. */
export function withoutFaultedAds(object, check) {
  const ads = (object?.ads || []).filter((ad) => !check({ ...object, ads: [ad] }).length);
  const kept = { ...object, ads };
  return check(kept).length ? null : kept;
}

/** An ad idea as the truth judge reads it: its words and what its picture asks for. Pure. */
export const asJudged = (ad) => ({ on_image: ad.on_image_words, headline: ad.headline, primary_text: ad.primary_text, image_prompt: ad.image_prompt, photo: ad.photo, layout: ad.picture });

/**
 * The caller's judge and the truth judge, at once, as one list of { index, fault }.
 * ⚠️ EVERY PATH'S CLAIMS ARE JUDGED, NOT ONLY THE CHAT'S (owner call 2026-10-11). The checks catch
 * a figure; only a reading catches "VEGAN" on a pack with a whey bar (v3/judgeClaims.js).
 */
async function judgeAll(object, { judge, research, ownerSaid = null, meter }) {
  const [theirs, truth] = await Promise.all([
    judge ? judge(object) : [],
    research?.sections ? judgeClaims({ ads: object.ads.map(asJudged), research, ownerSaid, meter }) : [],
  ]);
  const faults = new Map();
  for (const { index, fault } of theirs) faults.set(index, [...(faults.get(index) || []), fault]);
  for (const { n, problems } of truth) if (object.ads[n - 1]) faults.set(n - 1, [...(faults.get(n - 1) || []), ...problems]);
  return [...faults].map(([index, list]) => ({ index, fault: list.join(" ") }));
}

/**
 * Writes, checks, and sends a refused set back, twice at most.
 *
 * ⚠️ ONLY THE ADS AT FAULT ARE REWRITTEN. A menu refused for one invented number used to be
 * written again whole (~20-30s of Opus), and a set still refused went back to the chat, which
 * asked for a fresh one. Now the writer sees its whole set and sends back only the ads named,
 * so the rest stay exactly as checked, under the same checks.
 * @param {{ prompt: string, schema: import("zod").ZodTypeAny, check: (object) => string[], meter?: object, repairs?: number }} args
 *   repairs: how many times a refused set goes back. The chat asks for one, since the owner is
 *   waiting on the drawing too.
 * @returns {Promise<{ object, firstFaults: string[], faults: string[] }>} faults are what is still wrong after the repairs
 */
// research: the business's facts; given, every ad's claims are judged against them (v3/judgeClaims).
// deadline: when the writing must be done (a chat turn, turnClock.js), or null. A round that would
// not fit is skipped and what it would have fixed is reported instead, never dropped.
export async function writeAdIdeas({ prompt, schema, check, judge = null, research = null, ownerSaid = null, meter = null, repairs = REPAIRS, deadline = null }) {
  const call = (messages, shape = schema) => generateObjectWithFallback("analysis", {
    native: true,
    schema: shape, messages, maxOutputTokens: 16000,
    // ⚠️ SONNET 5.5 AT MEDIUM, NOT OPUS 4.8 AT HIGH (speed audit 2026-10-11): the same menu in
    // 26-31s instead of 116-127s, with the same bets and as few fact faults on three businesses,
    // and graded on drawn ads before it shipped (artifact round "Speed").
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
    ...(meter ? { meter } : { unmetered: "ad idea writer" }),
  }, "claude-sonnet-5");
  // Sends the set back once with what was wrong: only the ads at fault when they alone hold it.
  const element = schema?.shape?.ads?.element;
  const resend = async (object, fixThese, bad) => {
    const before = [{ role: "user", content: prompt }, { role: "assistant", content: JSON.stringify(object) }];
    const sentBack = JSON.stringify({ recorded: false, fix_these: fixThese });
    if (!bad || !element) {
      return (await call([...before, { role: "user", content: `That set was sent back: ${sentBack}\nSend the whole set again with every one fixed.` }])).object;
    }
    const named = bad.map((i) => `ad ${i + 1} ("${object.ads[i].argument}")`).join(", ");
    const { object: fixed } = await call([...before, {
      role: "user",
      content: `That set was sent back: ${sentBack}\nThe faults are in ${named} of your list. Send only those ${bad.length} again, in that order, each fixed and still a different bet from every other ad in the set and every ad the brief says is already made.`,
    }], z.object({ ads: z.array(element).length(bad.length) }));
    const ads = [...object.ads];
    bad.forEach((at, k) => { ads[at] = fixed.ads[k]; });
    return { ...object, ads };
  };
  // ⚠️ ONE WRITE, ONE JUDGED REPAIR (owner call 2026-10-11: every step must buy quality). The truth
  // judge reads the first write, and what it and the checks found goes back in ONE resend of only
  // the ads at fault, priced by how many it rewrites. It was write, repair, repair, judge, resend,
  // check resend: up to six Opus calls one after another, each priced as a whole set.
  const t0 = Date.now();
  let object = plainPunctuation((await call([{ role: "user", content: prompt }])).object);
  const perAdMs = (Date.now() - t0) / Math.max(1, object.ads?.length || 1);
  console.log(`[perf] · ad writer wrote ${object.ads?.length ?? 1} in ${Date.now() - t0}ms`);
  const fits = (ms) => !deadline || deadline - Date.now() > ms;
  const fitsFor = (n) => fits(perAdMs * n + ROUND_OVERHEAD_MS);
  const firstFaults = check(object);
  const tJudge = Date.now();
  const judged = !element ? [] : fits(JUDGE_MS) ? await judgeAll(object, { judge, research, ownerSaid, meter }) : null;
  console.log(`[perf] · ad writer judged in ${Date.now() - tJudge}ms: ${firstFaults.length} check faults, ${judged?.length ?? "no"} judged at fault`);
  // What the judge found, said by the ad's argument so it still reads right after a drop.
  const said = (list) => list.map((j) => `"${object.ads[j.index]?.argument || `Ad ${j.index + 1}`}": ${j.fault}`);
  const unjudged = judged === null && research?.sections ? [NOT_JUDGED] : [];
  const atFault = (faults, extra = []) => {
    const bad = adsAtFault(object, check);
    const set = faults.length && !bad ? (object.ads || []).map((_, i) => i) : bad || [];
    return [...new Set([...set, ...extra])].sort((x, y) => x - y);
  };
  let faults = firstFaults;
  let leftJudged = judged || [];
  const whole = !element || !Array.isArray(object.ads);
  for (let round = 0; round < repairs; round += 1) {
    const bad = whole ? (faults.length ? [0] : []) : atFault(faults, leftJudged.map((j) => j.index));
    if (!bad.length || !fitsFor(whole ? 1 : bad.length)) break;
    const tRepair = Date.now();
    object = plainPunctuation(await resend(object, [...faults, ...leftJudged.map((j) => j.fault)], whole || bad.length === object.ads.length ? null : bad));
    console.log(`[perf] · ad writer repaired ${whole ? "the set" : bad.length} in ${Date.now() - tRepair}ms`);
    faults = check(object);
    leftJudged = [];
  }
  return { object, firstFaults, faults: [...faults, ...said(leftJudged), ...unjudged] };
}

/**
 * ⚠️ AN EM DASH OR A SEMICOLON IS FIXED IN CODE, NOT BY A REWRITE (owner call 2026-10-11). The owner's
 * rule holds (no machine punctuation in copy); a whole Opus round to swap one character was waste.
 * Copy only, before the owner sees anything. Pure.
 */
const COPY_KEYS = ["argument", "on_image_words", "headline", "primary_text", "description"];
const plain = (text) => String(text)
  .replace(/\s*[—–]\s*/g, ", ")
  .replace(/\s*;\s*([a-z])/g, (_, c) => `. ${c.toUpperCase()}`)
  .replace(/\s*;\s*/g, ". ");
export function plainPunctuation(object) {
  if (!Array.isArray(object?.ads)) return object;
  return { ...object, ads: object.ads.map((ad) => Object.fromEntries(Object.entries(ad).map(([k, v]) => [k, COPY_KEYS.includes(k) && typeof v === "string" ? plain(v) : v]))) };
}
