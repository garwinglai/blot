/**
 * The /start conversation with landing pages switched back on.
 *
 * ⚠️ THE THREE "WHICH HALF LANDED" LINES ONLY MEAN ANYTHING WHEN THERE ARE TWO
 * HALVES, which is why they live here rather than in leadScript.test.js. The
 * feature is off by default (see landingPageEnabled.js), so in the shipped
 * config `event.audit` is always false and the only reachable line is
 * `brandNoPage`. These describe the contract that has to keep working for the
 * day the switch goes back on.
 */
vi.mock("@/lib/ads/landing/landingPageEnabled", () => ({
  LANDING_PAGE_ENABLED: true,
}));

import { describe, it, expect, vi } from "vitest";
import { EVENT, buildConversation } from "../leadScript";
import { SCRIPT, SURVEY_QUESTIONS } from "@/content/onboardingScript";

const confirmed = [{ t: EVENT.SITE_CONFIRMED }];
const allAnswers = SURVEY_QUESTIONS.map((q) => ({
  t: EVENT.SURVEY_ANSWER,
  q: q.key,
  v: q.options[0].value,
}));
const base = [...confirmed, ...allAnswers];
const text = (result) => result.messages.map((m) => m.text).join("\n");
const readyWith = (brand, audit) => ({ t: EVENT.ANALYSIS_READY, brand, audit });

describe("the analysis landing, with both halves running", () => {
  it("names both when both came back", () => {
    expect(text(buildConversation([...base, readyWith(true, true)])))
      .toContain(SCRIPT.ready.both);
  });

  /**
   * ⚠️ THE APOLOGY IS CORRECT HERE AND ONLY HERE. Blot genuinely tried to open
   * the page and could not, so saying the half is missing is a true report
   * rather than a confession to a job it never started.
   */
  it("admits which half is missing rather than papering over it", () => {
    expect(text(buildConversation([...base, readyWith(true, false)])))
      .toContain(SCRIPT.ready.brandOnly);
    expect(text(buildConversation([...base, readyWith(false, true)])))
      .toContain(SCRIPT.ready.pageOnly);
  });

  it("points at the page tab, which exists again", () => {
    expect(SCRIPT.ready.review).toMatch(/your page/i);
  });

  it("still says plainly when it got nothing at all", () => {
    expect(text(buildConversation([...base, readyWith(false, false)])))
      .toContain(SCRIPT.failed[0]);
  });
});
