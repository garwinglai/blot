import { describe, it, expect } from "vitest";
import { buildLeadFormBody } from "../leadForms";

describe("buildLeadFormBody", () => {
  const base = { name: "Lead form", privacyPolicyUrl: "https://acme.com/privacy" };

  it("requires a name and a privacy policy url", () => {
    expect(() => buildLeadFormBody({ privacyPolicyUrl: "x" })).toThrow(/name/i);
    expect(() => buildLeadFormBody({ name: "x" })).toThrow(/privacy/i);
  });

  it("maps friendly standard fields to Meta question enums", () => {
    const body = buildLeadFormBody({ ...base, standardFields: ["full_name", "email", "phone"] });
    const questions = JSON.parse(body.questions);
    expect(questions).toEqual([{ type: "FULL_NAME" }, { type: "EMAIL" }, { type: "PHONE" }]);
  });

  it("appends custom questions with options", () => {
    const body = buildLeadFormBody({
      ...base,
      standardFields: ["email"],
      customQuestions: [{ key: "budget", label: "Your budget?", options: ["<$1k", "$1k+"] }],
    });
    const questions = JSON.parse(body.questions);
    expect(questions[1]).toEqual({
      type: "CUSTOM",
      key: "budget",
      label: "Your budget?",
      options: [{ key: "<$1k", value: "<$1k" }, { key: "$1k+", value: "$1k+" }],
    });
  });

  it("embeds the privacy policy url Meta mandates", () => {
    const body = buildLeadFormBody(base);
    expect(JSON.parse(body.privacy_policy).url).toBe("https://acme.com/privacy");
  });

  it("falls back to an EMAIL question when none resolve", () => {
    const body = buildLeadFormBody({ ...base, standardFields: ["unknown"], customQuestions: [] });
    expect(JSON.parse(body.questions)).toEqual([{ type: "EMAIL" }]);
  });

  it("ships an intro card ONLY with both a headline and body (Meta needs title + content)", () => {
    // Meta rejects a title-only OR content-only context card, so a lone headline
    // (or lone body) must NOT emit a card — this was the launch-failure bug.
    expect(buildLeadFormBody(base).context_card).toBeUndefined();
    expect(buildLeadFormBody({ ...base, headline: "Hi" }).context_card).toBeUndefined();
    expect(buildLeadFormBody({ ...base, description: "Body only" }).context_card).toBeUndefined();

    const body = buildLeadFormBody({ ...base, headline: "Get a quote", description: "Takes 20 seconds." });
    const card = JSON.parse(body.context_card);
    expect(card.title).toBe("Get a quote");
    expect(card.content).toEqual(["Takes 20 seconds."]);
    expect(card.style).toBe("PARAGRAPH_STYLE");
  });

  it("defaults the thank-you title/body even when passed null (Meta #100 guard)", () => {
    // normalizeSpec sends null for a blank field; default params only fill
    // undefined, so buildLeadFormBody must coalesce null → real copy itself.
    const body = buildLeadFormBody({ ...base, thankYouTitle: null, thankYouBody: null });
    const ty = JSON.parse(body.thank_you_page);
    expect(ty.title).toBeTruthy();
    expect(ty.body).toBeTruthy();
  });

  it("does not let a whitespace-only thank-you title through", () => {
    const body = buildLeadFormBody({ ...base, thankYouTitle: "   " });
    expect(JSON.parse(body.thank_you_page).title.trim()).not.toBe("");
  });
});
