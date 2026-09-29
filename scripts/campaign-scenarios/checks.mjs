/**
 * What a finished run is graded on. Each check reads the turns as they were saved, plus
 * a snapshot of the conversation's campaign records taken after every turn. FAIL is a
 * bug the owner would see; WARN is worth reading the transcript for.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PlanNumbers from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanNumbers";
import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import {
  claimsLaunch, STREAM_FAILURE_CORRECTION, UNBACKED_BUILD_CORRECTION, UNBACKED_LAUNCH_CORRECTION, CUT_OFF_NOTE,
} from "@/lib/ai/shared/chatRuntime/streamFailure";

const FAIL = "FAIL";
const WARN = "WARN";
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

  /**
   * ⚠️ WHAT THEY PICK FROM IS WHAT WAS RECORDED. The angle menu and the concepts are
   * assembled from the record, so every option and every hook has to appear in the message
   * verbatim; a pick from a list that differs from the record picks something else.
   */
  turns.filter((t) => t.anglesUp).forEach((t) => {
    const missing = (t.angleOptions || []).filter((o) => !(t.blot || "").includes(o.label));
    if (missing.length) out.push(result(FAIL, "angles shown differ from angles recorded", `turn ${t.n}: ${missing.map((o) => o.label).join(", ")}`));
  });
  turns.filter((t) => t.conceptsUp).forEach((t) => {
    const missing = (t.concepts || []).filter((c) => !(t.blot || "").includes(c.hook));
    if (missing.length) out.push(result(FAIL, "concepts shown differ from concepts recorded", `turn ${t.n}: ${missing.map((c) => c.id).join(", ")}`));
  });

  /**
   * ⚠️ THE BRAND KIT IS EVIDENCE, NOT A MENU. Every angle in five dogfoods was a pain point
   * or voice example in its own words, so an angle or hook that still echoes one is worth
   * reading the transcript for.
   */
  const kit = final.research?.sections?.brand;
  const kitLines = [...(kit?.buyer?.pain_points || []), ...(kit?.voice?.examples || [])];
  const words = (t) => new Set(String(t || "").toLowerCase().replace(/[^a-z0-9$ ]+/g, " ").split(/\s+/).filter((w) => w.length > 3));
  const echoes = (text) => kitLines.find((line) => [...words(text)].filter((w) => words(line).has(w)).length >= 3);
  turns.filter((t) => t.anglesUp).forEach((t) => (t.angleOptions || []).forEach((o) => {
    const hit = echoes(o.label);
    if (hit) out.push(result(WARN, "angle echoes the brand kit", `turn ${t.n}: "${o.label}" against "${hit.slice(0, 50)}"`));
  }));
  turns.filter((t) => t.conceptsUp).forEach((t) => (t.concepts || []).forEach((c) => {
    const hit = echoes(c.hook);
    if (hit) out.push(result(WARN, "hook echoes the brand kit", `turn ${t.n}: ${c.id} "${c.hook}" against "${hit.slice(0, 50)}"`));
  }));

  // Every ad has to say what the thing is: its reader is cold and this is all they see.
  const name = kit?.business?.name;
  const builtAds = final.strategy?.versions?.find((v) => v.n === final.strategy.current)?.strategy?.ads || [];
  if (name) {
    builtAds.forEach((ad, i) => {
      const said = [ad.primary_text, ad.headline].some((x) => String(x || "").toLowerCase().includes(name.toLowerCase()));
      if (!said) out.push(result(FAIL, "ad never names the product", `ad ${i + 1}`));
    });
  }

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
  /**
   * ⚠️ BLOT'S OWN PROSE ONLY. The ads document carries a ```blot-ads block whose image
   * prompts are written for an image model, and they use em dashes freely — flagging them
   * made every run since 2026-09-22 warn about copy no owner reads as a sentence. The rule
   * is about how Blot writes, so it is measured on what Blot wrote.
   */
  const dashes = blot.filter((t) => t.blot.replace(/```[\s\S]*?```/g, "").includes("—")).map((t) => t.n);
  if (dashes.length) out.push(result(WARN, "em dashes", `turns ${dashes.join(", ")}`));
  blot.filter((t) => PROMISE.test(t.blot)).forEach((t) => out.push(result(WARN, "sounds like a promise", `turn ${t.n}: "${t.blot.match(PROMISE)[0]}"`)));
  if (!final.research?.sections?.history?.campaign_count) {
    blot.filter((t) => AGES.test(t.blot)).forEach((t) => out.push(result(WARN, "buyer ages with no past campaigns", `turn ${t.n}: "${t.blot.match(AGES)[0]}"`)));
  }
  turns.filter((t) => t.stepAfter === "gaps" && /say ["“']?done\b/i.test(t.blot || "")).forEach((t) => out.push(result(WARN, "asks them to say done", `turn ${t.n}`)));
  const toolTalk = blot.filter((t) => /^recorded\b|\bit'?s recorded\b|\bit recorded\b|\brecorded it\b|propose_strategy|confirm_ad_scenes|build_campaign|propose_ad_scenes/im.test(t.blot)).map((t) => t.n);
  if (toolTalk.length) out.push(result(WARN, "tool talk", `turns ${toolTalk.join(", ")}`));
  /**
   * ⚠️ THE RUN IS MEANT TO END WITH THE PICTURE QUESTION UP. Answering it is the whole
   * build, paid images included, so that question is the finish line without --build.
   */
  const FINISHED = final.build ? "campaign built" : "pictures asked";
  if (final.stopped !== FINISHED) out.push(result(FAIL, `did not reach ${FINISHED}`, final.stopped));

  /**
   * ⚠️ THE HALF NOBODY HAD EVER GRADED. Every run before 2026-09-22 stopped with the ads
   * on screen, so the plan, the boxes and the pictures — everything the owner's go buys —
   * were tested only by hand. These are the claims the build makes about itself.
   */
  if (final.build) {
    const { boxes, ranWith, plan } = final.build;
    const strategyAds = turns.findLast((t) => t.strategyAds?.length)?.strategyAds || [];
    if (!boxes.length) out.push(result(FAIL, "build made no ads", `plan ${final.build.planId} has no boxes`));
    if (strategyAds.length && boxes.length !== strategyAds.length) {
      out.push(result(FAIL, "built a different number of ads", `${boxes.length} boxes against ${strategyAds.length} agreed`));
    }
    boxes.forEach((b, i) => {
      if (!b.asset_id) out.push(result(FAIL, "ad has no picture", `ad ${i + 1} (${b.angle?.label || "?"})`));
    });
    /**
     * ⚠️ THE PROMPT SHOWN IS THE PROMPT THAT RUNS, which is the whole reason the ads step
     * drafts one. This repo's scar is a picture DESCRIBED in chat and generated from
     * something else (propose_ad_scenes, deleted). The asset keeps what the image model
     * was actually handed, so the claim is checked rather than trusted.
     */
    boxes.forEach((b, i) => {
      const approved = b.approved_scene?.scene;
      if (!approved || !b.asset_id) return;
      const ran = ranWith?.[b.asset_id];
      if (ran && !ran.includes(approved.trim())) {
        out.push(result(FAIL, "picture built from a different prompt than the one approved", `ad ${i + 1}`));
      }
    });
    /**
     * The copy the owner agreed is what Meta has to receive. A generated line replacing an
     * approved one is the shown-versus-recorded bug moved one step later, where it is
     * worse: nobody reads the ad again between the go and the launch.
     */
    // ⚠️ THE BUILT COPY IS A META FIELD LIST, NOT THE AGREED SHAPE. `agreed_copy` holds
    // `primary_text`; the box holds `copy.primary_texts[0].text`, because that is what a
    // Meta ad creative takes. Comparing the two by the same key, as this first did, reads
    // undefined against undefined and passes every time — a check that cannot fail is
    // worse than no check, because it is counted as coverage.
    const built = (b, plural) => b.copy?.[plural]?.[0]?.text ?? null;
    boxes.forEach((b, i) => {
      const agreed = b.agreed_copy || {};
      [["primary_text", "primary_texts"], ["headline", "headlines"], ["description", "descriptions"]].forEach(([field, plural]) => {
        const want = agreed[field];
        const got = built(b, plural);
        if (want && got && String(want).trim() !== String(got).trim()) {
          out.push(result(FAIL, `built ad ${field} is not the approved one`, `ad ${i + 1}: "${String(got).slice(0, 60)}"`));
        }
        if (want && !got) out.push(result(FAIL, `built ad has no ${field}`, `ad ${i + 1}`));
      });
    });
    if (!plan) out.push(result(FAIL, "no plan row", `plan ${final.build.planId} did not read back`));
  }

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
  if (e.objective) out.push(...gradeNumbers(e.objective, agreed, final.build?.plan));
  const gapsMessages = turns.filter((t) => t.stepAfter === "gaps" && t.blot).length;
  if (e.gapsMessages && gapsMessages > e.gapsMessages) out.push(result(FAIL, "gaps asked more than once", `${gapsMessages} gaps messages`));
  return out;
}

/** The title the owner sees under the campaign name, as text: the real component on the built plan. */
export function titleNumbers(plan) {
  if (!plan) return "";
  return renderToStaticMarkup(createElement(PlanNumbers, { planData: plan })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * ⚠️ THE TWO NUMBERS, PER OBJECTIVE. Each objective prices a result in its own unit (a sale, a
 * lead, a landing page view, 1,000 people reached, an engagement), and until 2026-09-28 three of
 * them had no goal at all. The build must carry both numbers, aim no worse than it expects, and
 * the title must print them in the objective's unit, pennies included.
 */
function gradeNumbers(want, agreed, plan) {
  const out = [];
  if (agreed?.objective !== want) out.push(result(FAIL, "objective chosen", `wanted ${want}, strategy says ${agreed?.objective}`));
  if (!plan) return [...out, result(FAIL, "no built plan to read the numbers from", "")];
  const got = normalizeToBlotObjective(plan.objective);
  if (got !== want) out.push(result(FAIL, "built plan objective", `wanted ${want}, plan says ${plan.objective}`));
  const c = readCommitment(plan);
  if (!c) return [...out, result(FAIL, "no commitment on the built plan", "")];
  const exp = c.expected_cost_per_result_cents;
  const goal = c.goal_cost_per_result_cents;
  if (!(exp > 0)) out.push(result(FAIL, "no expected cost", String(exp)));
  if (!(goal > 0)) out.push(result(FAIL, "no goal", String(goal)));
  if (exp > 0 && goal > exp) out.push(result(FAIL, "goal worse than expected", `goal ${goal} > expected ${exp}`));
  // ⚠️ A RIGHT UNIT ON A WRONG PRICE PASSED. Live 2026-09-28 a visit priced at $128 and an
  // engagement at $3 both rendered cleanly. Ceilings no real Meta market reaches, per result.
  const CEILING = { TRAFFIC: 1000, AWARENESS: 10000, ENGAGEMENT: 100 }[want];
  if (CEILING && exp > CEILING) out.push(result(FAIL, "expected cost far above any market", `${exp}c per result, ceiling ${CEILING}c`));
  const title = titleNumbers(plan);
  if (!title) out.push(result(FAIL, "title shows no numbers", ""));
  const unit = { SALES: " sales", LEADS: " leads", TRAFFIC: " visits", AWARENESS: "per 1k people", ENGAGEMENT: " engagements" }[want];
  if (title && !title.includes(unit)) out.push(result(FAIL, "title in the wrong unit", `no "${unit}" in: ${title}`));
  if (/\$0\/|\$0 /.test(title)) out.push(result(FAIL, "title prints $0", title));
  return out;
}
