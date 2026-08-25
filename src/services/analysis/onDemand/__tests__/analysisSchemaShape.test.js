import { describe, it, expect } from "vitest";
import { zodSchema } from "@ai-sdk/provider-utils";
import { AnalysisSchema } from "../reason";

/**
 * Anthropic compiles a grammar from this schema and REFUSES more than 24 optional
 * parameters:
 *
 *   400 "Schemas contains too many optional parameters (25), which would make grammar
 *        compilation inefficient ... (limit: 24)"
 *
 * On 2026-08-24 the sheet sat at exactly 25 and EVERY analysis 400'd — for every user,
 * on every campaign, silently (see the streamReason hang it triggered). Nothing in the
 * type system or the test suite noticed, because the schema is valid zod; only the
 * provider objects. This test is the tripwire that was missing.
 *
 * It asserts on the JSON Schema the AI SDK actually hands the provider — not on the zod
 * source — because the gap between them is exactly where the bug lived: `.default([])`
 * reads like a value but compiles to an ABSENT `required` entry, so it counts as optional.
 */
describe("AnalysisSchema — the shape Anthropic has to compile", () => {
  const json = zodSchema(AnalysisSchema).jsonSchema;

  /** Walk every nested object + array item; collect keys missing from their `required`. */
  function optionalParams(node, path = "", found = []) {
    if (!node || typeof node !== "object") return found;
    if (node.properties) {
      const required = new Set(node.required || []);
      for (const [key, child] of Object.entries(node.properties)) {
        if (!required.has(key)) found.push(`${path}${key}`);
        optionalParams(child, `${path}${key}.`, found);
      }
    }
    if (node.items) optionalParams(node.items, `${path}[].`, found);
    for (const branch of ["anyOf", "oneOf", "allOf"]) {
      if (Array.isArray(node[branch])) node[branch].forEach((n) => optionalParams(n, path, found));
    }
    for (const defs of [node.$defs, node.definitions]) {
      if (defs) for (const [k, v] of Object.entries(defs)) optionalParams(v, `${k}.`, found);
    }
    return found;
  }

  it("has NO optional parameters, so it can never approach the 24 ceiling", () => {
    // Not "< 24" on purpose. Permissiveness here is spelled `.nullable()` (a required key
    // whose value may be null), which costs nothing against the ceiling. A single
    // `.optional()` or `.default()` creeping back in should fail loudly at zero, while
    // there is still 24 slots of runway, rather than quietly at 25 in production.
    expect(optionalParams(json)).toEqual([]);
  });

  it("keeps the permissive contract: every non-array leaf may be null", () => {
    // The whole point of the .optional() → .nullable() swap. If these became strictly
    // typed, a stray null would fail the WHOLE object and we'd lose the verdict AND the
    // recommendations — the exact failure the permissive schema exists to prevent.
    expect(json.properties.composite_health.type).toEqual(["string", "null"]);
    expect(json.properties.body.type).toEqual(["string", "null"]);
    const rec = json.properties.recommendations.items.properties;
    for (const key of ["title", "target_ref", "goal", "urgency"]) {
      expect(rec[key].type, `recommendations[].${key}`).toEqual(["string", "null"]);
    }
    expect(rec.priority_rank.type).toEqual(["number", "null"]);
  });

  it("keeps the lists plain required arrays, so the grammar stays anyOf-free", () => {
    // A constrained model emits [] when it has nothing, so nullable arrays would buy
    // nothing and cost an anyOf branch in the compiled grammar. coerce() restores [] if
    // one ever arrives null anyway.
    for (const key of ["recommendations", "advisories", "worklist"]) {
      expect(json.properties[key].type, key).toBe("array");
    }
    expect(JSON.stringify(json)).not.toMatch(/"anyOf"|"oneOf"|"allOf"/);
  });

  it("still demands the two fields a report is worthless without", () => {
    expect(json.required).toContain("headline");
    expect(json.properties.recommendations.items.required).toContain("action_type");
    expect(json.properties.recommendations.items.required).toContain("why");
  });
});
