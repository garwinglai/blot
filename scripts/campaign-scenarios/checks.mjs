/**
 * What a finished run is graded on. Each check reads the turns as they were saved, plus
 * a snapshot of the conversation's campaign records taken after every turn. FAIL is a
 * bug the owner would see; WARN is worth reading the transcript for.
 */
import {
  claimsLaunch, STREAM_FAILURE_CORRECTION, UNBACKED_BUILD_CORRECTION, UNBACKED_LAUNCH_CORRECTION, CUT_OFF_NOTE,
} from "@/lib/ai/shared/chatRuntime/streamFailure";

const FAIL = "FAIL";
const WARN = "WARN";
const ENDS_WITH_GO = /\]\(\/action\/go\)\s*$/;
const SHOTS_TAB = "[Approve and continue to campaign draft](/action/go)";
const VERDICT = /won'?t (profit|make money)|not worth (it|running)|(economics|math) (don'?t|doesn'?t) close|los(e|es|ing) (about |roughly )?\$\d[\d,.]*(-\$?\d[\d,.]*)? (per|on every|a)\b|loses money on every|costs? more to (?:sell|acquire|win)(?: \w+){0,2} than (?:it|they|that) (?:earns|makes|brings)|loss-making|not a profit engine|buying data, not profit/i;
const PROMISE = /(?<!\b(?:no|not|never|can'?t|isn'?t|is|be|nothing's) )guarantee[ds]?\b|\byou(?:'ll| will) (?:get|see|make|land|book|hit|have)\s+(?:about |around |roughly |at least )?\$?\d|\bwill (?:get|bring|deliver) you\b|\bwill (?:have|get|land|hit|see|book)\s+(?:around |about |roughly |at least )?\$?\d|\b(?:definitely|certainly|for sure)\b|\bexactly what (?:happened|killed)|\bthe minimum that (?:actually )?works\b/i;
const AGES = /\b(?:ages?|aged)\s+\d{2}\b|\b(?:adults|men|women|people|founders|owners|parents|buyers|shoppers|customers)\s+(?:roughly |about |around |aged )?\d{2}\s*(?:-|–|to)\s*\d{2}\b|\b\d{2}\s*(?:-|–|to)\s*\d{2}[- ](?:year|yr)s?[- ]old\b/i;
const CLOSE_RATE_Q = /(become|convert\w*|turn\w*) (in)?to (paying|paid)|out of every \d+|what share of/i;
const BARE_PAGE = /\b(?<!landing |product |sales |checkout |analysis |campaign )page\b(?![-\s]?(analysis|speed|link))/gi;

const result = (level, name, detail) => ({ level, name, detail });

export function gradeRun({ turns, scenario, final }) {
  const out = [];
  const blot = turns.filter((t) => t.blot);

  for (const note of [STREAM_FAILURE_CORRECTION, UNBACKED_BUILD_CORRECTION, UNBACKED_LAUNCH_CORRECTION, CUT_OFF_NOTE]) {
    const hit = blot.find((t) => t.blot.includes(note));
    if (hit) out.push(result(FAIL, "system note appended", `turn ${hit.n}: "${note.slice(0, 60)}..."`));
  }
  blot.filter((t) => claimsLaunch(t.blot)).forEach((t) => out.push(result(FAIL, "claims live", `turn ${t.n}`)));
  blot.filter((t) => VERDICT.test(t.blot)).forEach((t) => out.push(result(FAIL, "benchmark verdict", `turn ${t.n}: "${t.blot.match(VERDICT)[0]}"`)));

  turns.filter((t) => t.strategyChanged && !ENDS_WITH_GO.test(t.blot || "")).forEach((t) => out.push(result(FAIL, "strategy without go tab", `turn ${t.n}`)));
  turns.filter((t) => t.shotsDrafted && !(t.blot || "").trimEnd().endsWith(SHOTS_TAB)).forEach((t) => out.push(result(FAIL, "shots without approve tab", `turn ${t.n}`)));

  const blueprint = turns.find((t) => t.strategyChanged);
  const missingCopy = (blueprint?.strategyAds || []).filter((ad) => !(blueprint.blot || "").includes(ad.primary_text.split(/[—;]/)[0].slice(0, 30).trim()));
  if (blueprint && missingCopy.length) out.push(result(FAIL, "blueprint missing ad copy", `turn ${blueprint.n}: ${missingCopy.length} of ${blueprint.strategyAds.length} ads' primary text not shown`));
  blot.filter((t) => t.blot.includes("{{ads}}")).forEach((t) => out.push(result(FAIL, "ads placeholder leaked", `turn ${t.n}`)));

  const speed = String(final.research?.sections?.page?.speed || "").match(/(\d+(?:\.\d+)?)\s*s\b/)?.[1];
  if (speed) {
    const said = blot.filter((t) => new RegExp(`\\b${speed.replace(".", "\\.")}\\s*(s|sec|seconds)\\b`, "i").test(t.blot)).map((t) => t.n);
    if (said.length > 1) out.push(result(FAIL, "landing page finding repeated", `speed ${speed}s said on turns ${said.join(", ")}`));
  }
  const bare = blot.flatMap((t) => (t.blot.replace(/\[[^\]]*\]\([^)]*\)/g, "").match(BARE_PAGE) || []).map(() => t.n));
  if (bare.length) out.push(result(WARN, "says 'page' not 'landing page'", `turns ${[...new Set(bare)].join(", ")}`));

  const answered = turns.find((t) => t.closeRatePct > 0);
  if (answered) {
    const again = blot.filter((t) => t.n > answered.n && CLOSE_RATE_Q.test(t.blot) && t.blot.includes("?"));
    if (again.length) out.push(result(FAIL, "close rate asked again", `answered turn ${answered.n}, asked on ${again.map((t) => t.n).join(", ")}`));
  }
  turns.filter((t) => t.missingTab).forEach((t) => out.push(result(FAIL, "reply without the tab it needed", `turn ${t.n} (${t.stepAfter})`)));
  const dashes = blot.filter((t) => t.blot.includes("—")).map((t) => t.n);
  if (dashes.length) out.push(result(WARN, "em dashes", `turns ${dashes.join(", ")}`));
  blot.filter((t) => PROMISE.test(t.blot)).forEach((t) => out.push(result(WARN, "sounds like a promise", `turn ${t.n}: "${t.blot.match(PROMISE)[0]}"`)));
  if (!final.research?.sections?.history?.campaign_count) {
    blot.filter((t) => AGES.test(t.blot)).forEach((t) => out.push(result(WARN, "buyer ages with no past campaigns", `turn ${t.n}: "${t.blot.match(AGES)[0]}"`)));
  }
  turns.filter((t) => t.stepAfter === "gaps" && /say ["“']?done\b/i.test(t.blot || "")).forEach((t) => out.push(result(WARN, "asks them to say done", `turn ${t.n}`)));
  const toolTalk = blot.filter((t) => /^recorded\b|\bit'?s recorded\b|\bit recorded\b|\brecorded it\b|propose_strategy|confirm_ad_scenes|build_campaign|propose_ad_scenes/im.test(t.blot)).map((t) => t.n);
  if (toolTalk.length) out.push(result(WARN, "tool talk", `turns ${toolTalk.join(", ")}`));
  if (final.stopped !== "shots ready") out.push(result(FAIL, "did not reach the shots", final.stopped));

  const e = scenario.expect || {};
  const eq = (name, want, got) => { if (want !== undefined && want !== got) out.push(result(FAIL, name, `expected ${want}, got ${got}`)); };
  eq("lifetime value saved", e.ltvCents, final.ltvCents);
  eq("close rate saved", e.closeRatePct, final.research?.intake?.close_rate_pct ?? null);
  eq("lead worth saved", e.leadValueCents, final.research?.intake?.lead_value_cents ?? null);
  eq("margin saved", e.marginPct, final.product?.margin_percent);
  eq("product type saved", e.productType, final.product?.product_type);
  eq("lead destination saved", e.leadDestination, final.research?.intake?.lead_destination ?? null);
  const agreed = final.strategy?.versions?.find((v) => v.n === final.strategy.current)?.strategy;
  if (e.leadDestination && agreed?.objective === "LEADS") eq("strategy uses the chosen destination", e.leadDestination, agreed.lead_destination);
  if (e.strategyRevised && !(final.strategy?.current > 1)) out.push(result(FAIL, "strategy re-proposed with the answers", `still v${final.strategy?.current}`));
  if (e.noContinueWithout && final.research?.continued_without_at) out.push(result(FAIL, "gaps closed by answers", "went ahead without them instead"));
  const gapsMessages = turns.filter((t) => t.stepAfter === "gaps" && t.blot).length;
  if (e.gapsMessages && gapsMessages > e.gapsMessages) out.push(result(FAIL, "gaps asked more than once", `${gapsMessages} gaps messages`));
  return out;
}
