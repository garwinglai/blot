import { describe, it, expect } from "vitest";
import { zodSchema } from "@ai-sdk/provider-utils";
import { AnalysisSchema } from "../reason";

/**
 * Anthropic compiles a grammar from this schema and enforces TWO SEPARATE ceilings.
 * Both are hard 400s, and they pull against each other:
 *
 *   400 "too many optional parameters (25) ... (limit: 24)"
 *   400 "too many parameters with union types (19 parameters with type arrays or
 *        anyOf). This causes exponential compilation cost ... (limit: 16)"
 *
 * The history is the reason this file asserts both. On 2026-08-24 the sheet sat at 25
 * optionals and every analysis 400'd, for every user, on every campaign. The fix
 * converted all of them to `.nullable()` — which cleared the optional ceiling and
 * landed straight on the union one at 19, so analysis stayed broken for another day.
 * A test that had only ever known about one limit would have passed both times.
 *
 * The lesson encoded here: the two budgets are spent from the same schema, so a test
 * that guards one number invites the next fix to push the other over. Guard both, and
 * keep real headroom in each rather than optimising to the edge of either.
 *
 * All assertions read the JSON Schema the AI SDK actually hands the provider, never the
 * zod source, because the gap between them is where both bugs lived: `.default([])`
 * reads like a value but compiles to an ABSENT `required` entry, and `.nullable()`
 * reads like a type refinement but compiles to a `type: [T, "null"]` union.
 */
describe("AnalysisSchema — the shape Anthropic has to compile", () => {
  const json = zodSchema(AnalysisSchema).jsonSchema;

  /**
   * Walk every nested object and array item once, collecting both budgets.
   * Anthropic counts TOTALS across the whole schema, not per level, so the walk has
   * to descend through `properties`, `items`, `$defs`, and anyOf branches alike.
   */
  function budgets(node, path = "", acc = { optional: [], union: [] }) {
    if (!node || typeof node !== "object") return acc;
    if (node.properties) {
      const required = new Set(node.required || []);
      for (const [key, child] of Object.entries(node.properties)) {
        const at = `${path}${key}`;
        if (!required.has(key)) acc.optional.push(at);
        if (Array.isArray(child?.type) || child?.anyOf || child?.oneOf) acc.union.push(at);
        budgets(child, `${at}.`, acc);
      }
    }
    if (node.items) budgets(node.items, `${path}[].`, acc);
    for (const branch of ["anyOf", "oneOf", "allOf"]) {
      if (Array.isArray(node[branch])) node[branch].forEach((n) => budgets(n, path, acc));
    }
    for (const defs of [node.$defs, node.definitions]) {
      if (defs) for (const [k, v] of Object.entries(defs)) budgets(v, `${k}.`, acc);
    }
    return acc;
  }

  const { optional, union } = budgets(json);

  /**
   * ⚠️ A THIRD CEILING: TOTAL GRAMMAR SIZE. With nothing optional and no unions, three more
   * plain fields in `change` still 400'd every read: "The compiled grammar is too large"
   * (live, 2026-10-29). `change` is embedded twice (recommendations and worklist revisions), so
   * each field there costs two. Measured live at 47 properties: +3 strings in both copies was
   * accepted, +2 strings and an array in both was refused, so the edge is near 53 and arrays
   * weigh more. The tripwire sits well short of it. Crossing it means: re-run the live probe
   * (a schema refusal comes back in under a second), and prefer folding into an existing field
   * (as `targets` does) over adding one.
   */
  it("stays well inside the total grammar size (live edge near 53 properties)", () => {
    let total = 0;
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (node.properties) for (const c of Object.values(node.properties)) { total++; walk(c); }
      if (node.items) walk(node.items);
      for (const b of ["anyOf", "oneOf", "allOf"]) if (Array.isArray(node[b])) node[b].forEach(walk);
    };
    walk(json);
    expect(total).toBeLessThanOrEqual(49);
  });

  it("spends nothing from the optional budget (ceiling 24)", () => {
    // Zero, not "under 24", because permissiveness here never needs an absent key:
    // grammar-constrained decoding forces every required key to be present, so a
    // required field cannot produce the "did not match schema" failure this schema's
    // looseness exists to prevent. A single `.optional()` or `.default()` creeping
    // back in should fail here while the whole budget is still free.
    expect(optional).toEqual([]);
  });

  it("keeps the union budget to fields where null is part of the meaning (ceiling 16)", () => {
    // An exact list, not a count. Every entry is a field whose null carries
    // information the code reads — not a field the model might skip. Adding a
    // `.nullable()` for convenience has to fail this and be justified, because 12
    // such conveniences are what took the count to 19 and broke production.
    expect(union.sort()).toEqual([
      "advisories.[].answer_kind", // null = not a question
      "advisories.[].fact_key", //    null = not a question
      "advisories.[].monitor", //     null = not a manual_task
      "advisories.[].page_url", //    null = not a page finding; findPriorDestinationCheck MATCHES on it
      "plan_update.phase", //         null = no change (applyLivingStateUpdate keeps the prior)
      "plan_update.thesis_status", // null = no change (same)
      "recommendations.[].target_ref", // null = campaign-level, not a missing answer
    ]);
  });

  it("leaves real headroom in both budgets, so the next field is free", () => {
    // The failure mode this guards is optimising to the edge: at 24/24 and 16/16 the
    // schema is correct and the next commit breaks production. Both ceilings are
    // asserted here so neither can be traded away to satisfy the other.
    expect(optional.length).toBeLessThanOrEqual(12);
    expect(union.length).toBeLessThanOrEqual(12);
  });

  it("keeps the permissive contract that actually matters: no enums, no caps", () => {
    // This is where the looseness lives now that most fields are plain required. A
    // z.enum or a .max() is what fails a WHOLE object on one stray value, losing the
    // verdict AND every recommendation. Values are taught in the prompt and coerced
    // downstream instead.
    const raw = JSON.stringify(json);
    expect(raw).not.toMatch(/"enum"/);
    expect(raw).not.toMatch(/"maxItems"/);
    expect(json.properties.composite_health.type).toBe("string");
    expect(json.properties.body.type).toBe("string");
  });

  it("inlines every object, with no $ref for Anthropic to resolve", () => {
    // The change block appears twice (a new move's change, a kept card's revised_change). Built
    // from one shared zod object it could compile to a $ref, so each use is its own copy.
    expect(JSON.stringify(json)).not.toMatch(/"\$ref"/);
    expect(json.properties.worklist.items.properties.revised_change.type).toBe("object");
  });

  it("keeps the lists plain required arrays", () => {
    // A constrained model emits [] when it has nothing, so nullable arrays would buy
    // nothing and cost a union slot each. coerce() restores [] if one arrives null.
    for (const key of ["recommendations", "advisories", "worklist"]) {
      expect(json.properties[key].type, key).toBe("array");
    }
  });

  it("still demands the fields a report is worthless without", () => {
    // `body` carries BOTH the read and the verdict now — its opening paragraph is lifted out as
    // the headline (see splitRead), so there is no separate headline field to require.
    expect(json.required).toContain("body");
    expect(json.required).toContain("composite_health");
    expect(json.properties.recommendations.items.required).toContain("action_type");
    expect(json.properties.recommendations.items.required).toContain("why");
  });
});
