/**
 * Tests for the scroll-to-active-card helpers used by PlanningPill.Resume.
 *
 * scrollToIntakeCard touches the DOM (not exercised here — no jsdom).
 * isCardSubmitted + findLatestUnsubmittedCard are pure and fully tested.
 */

import { describe, it, expect } from "vitest";
import { isCardSubmitted, findLatestUnsubmittedCard } from "../resumeHelpers";

describe("isCardSubmitted", () => {
  it("treats null inputs as 'everything submitted' (post-emit / new conv)", () => {
    expect(isCardSubmitted("product_pick", null)).toBe(true);
  });

  it("product_pick submitted when product_id_choice is set", () => {
    expect(isCardSubmitted("product_pick", { product_id_choice: "p1" })).toBe(true);
    expect(isCardSubmitted("product_pick", {})).toBe(false);
  });

  it("budget_schedule (+ legacy aliases) submitted only on confirmed_at", () => {
    expect(isCardSubmitted("budget_schedule", { budget_intent: { staged_at: "x" } })).toBe(false);
    expect(isCardSubmitted("budget_schedule", { budget_intent: { confirmed_at: "x" } })).toBe(true);
    expect(isCardSubmitted("budget", { budget_intent: { confirmed_at: "x" } })).toBe(true);
    expect(isCardSubmitted("schedule", { budget_intent: { confirmed_at: "x" } })).toBe(true);
  });

  it("meta_pixel submitted when pixel_id_choice key present (even if null)", () => {
    expect(isCardSubmitted("meta_pixel", { pixel_id_choice: "abc" })).toBe(true);
    expect(isCardSubmitted("meta_pixel", { pixel_id_choice: null })).toBe(true);
    expect(isCardSubmitted("meta_pixel", {})).toBe(false);
  });

  it("geo and customer_list use simple existence checks", () => {
    expect(isCardSubmitted("geo", { geo_intent: { country_code: "US" } })).toBe(true);
    expect(isCardSubmitted("geo", {})).toBe(false);
    expect(isCardSubmitted("customer_list", { customer_list_choice: "x" })).toBe(true);
    expect(isCardSubmitted("customer_list", {})).toBe(false);
  });

  it("catalog submitted via skip flag OR initiated_at", () => {
    expect(isCardSubmitted("catalog", { catalog_skipped: true })).toBe(true);
    expect(isCardSubmitted("catalog", { catalog_connect_initiated_at: "x" })).toBe(true);
    expect(isCardSubmitted("catalog", {})).toBe(false);
  });

  it("unknown card_type returns false (don't claim it's submitted)", () => {
    expect(isCardSubmitted("future_card_type", { something: "x" })).toBe(false);
  });
});

describe("findLatestUnsubmittedCard", () => {
  it("returns null for empty or non-array messages", () => {
    expect(findLatestUnsubmittedCard(null, {})).toBe(null);
    expect(findLatestUnsubmittedCard([], {})).toBe(null);
  });

  it("walks backwards, returns the latest unsubmitted card", () => {
    const messages = [
      { id: "m1", role: "user", content: "hi" },
      {
        id: "m2",
        role: "assistant",
        metadata: { intake_card_request: { card_type: "product_pick" } },
      },
      { id: "m3", role: "user", content: "picked one" },
      {
        id: "m4",
        role: "assistant",
        metadata: { intake_card_request: { card_type: "geo" } },
      },
    ];
    const out = findLatestUnsubmittedCard(messages, { product_id_choice: "p1" });
    expect(out).toEqual({ messageId: "m4", cardType: "geo" });
  });

  it("returns null when the latest card is already submitted (no older active card)", () => {
    // Latest-wins semantics: if the strategist surfaced a fresh card and the
    // user already submitted it, older cards in history are superseded — don't
    // resurface them. Resume falls through to the API in this case.
    const messages = [
      { id: "m1", role: "assistant", metadata: { intake_card_request: { card_type: "product_pick" } } },
      { id: "m2", role: "assistant", metadata: { intake_card_request: { card_type: "budget_schedule" } } },
    ];
    const out = findLatestUnsubmittedCard(messages, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
    });
    expect(out).toBe(null);
  });

  it("skips messages without intake_card_request", () => {
    const messages = [
      { id: "m1", role: "assistant", content: "just chatting" },
      { id: "m2", role: "user", content: "ok" },
      {
        id: "m3",
        role: "assistant",
        metadata: { intake_card_request: { card_type: "customer_list" } },
      },
      { id: "m4", role: "assistant", content: "no card here" },
    ];
    const out = findLatestUnsubmittedCard(messages, {});
    expect(out).toEqual({ messageId: "m3", cardType: "customer_list" });
  });

  it("returns null when no intake card messages exist at all", () => {
    const messages = [
      { id: "m1", role: "assistant", content: "no card" },
      { id: "m2", role: "user", content: "ok" },
    ];
    expect(findLatestUnsubmittedCard(messages, {})).toBe(null);
  });
});
