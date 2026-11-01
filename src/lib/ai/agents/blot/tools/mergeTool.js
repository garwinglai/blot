/**
 * One tool from several that do one job (step 3 of the one-agent simplification, 2026-10-31).
 *
 * ⚠️ THE OLD TOOLS STILL DO THE WORK. Each action is an existing tool, run exactly as before: its own
 * schema checks the arguments and its own execute runs. Only the name the model sees, the schema and
 * the description change, so a merge cannot change behavior. Anthropic and OpenAI both advise few,
 * distinct tools; the chat was handed up to 56, many overlapping.
 *
 * ⚠️ A FLAT SCHEMA WITH AN ACTION ENUM, NOT A UNION. Anthropic tool schemas refuse anyOf at the top
 * level, so every action's fields are optional here and the action's own schema enforces what it
 * needs. A missing field comes back as an error naming it (poka-yoke through the error).
 *
 * ⚠️ AN ACTION THAT DOES NOT APPLY STAYS IN THE ENUM AND SAYS WHY. Hiding it changes the schema turn to
 * turn; a plain "not here, because" answer costs one short step and teaches the model the boundary.
 * ⚠️ AND IT KEEPS ITS TOOL (step 7, 2026-11-01): a gated action passed without one dropped its fields
 * from the schema, so the schema still moved with the state and re-wrote the prompt cache. Pass
 * `{ tool, why }`; `why` alone still works, it just costs the action its fields.
 */
import { tool } from "ai";
import { z } from "zod";

/** An object schema's fields, looking through a refine or a default wrapped around it. Pure. */
export function shapeOf(schema) {
  let s = schema;
  for (let i = 0; i < 4 && s; i += 1) {
    if (s.shape) return s.shape;
    s = s._def?.schema || s._def?.innerType;
  }
  return null;
}

/** Every action's fields, optional, first definition kept. Pure. */
export function mergedShape(actions, key) {
  const shape = {};
  for (const a of Object.values(actions)) {
    const fields = a.fields || shapeOf(a.tool?.inputSchema) || {};
    for (const [name, field] of Object.entries(fields)) {
      if (name !== key && !shape[name]) shape[name] = field.optional();
    }
  }
  return shape;
}

const failed = (error, more = {}) => JSON.stringify({ error, ...more });

/**
 * @param {{ description: string, key?: string, actions: Record<string, { tool?: object, why?: string, args?: (input) => object, fields?: object }> }} spec
 *   tool: the existing tool this action runs; why: set when the action does not apply this turn;
 *   args: maps the merged input onto the tool's own fields (default: passed through); fields: the
 *   schema fields to show when `args` renames them.
 */
export function mergeTool({ description, key = "action", actions }) {
  const names = Object.keys(actions);
  const produced = new WeakMap();
  const execute = async (input = {}, options) => {
    const name = input[key];
    const a = actions[name];
    if (!a) return failed(`unknown ${key}`, { use_one_of: names });
    // The owner never hears about a refusal (yardstick step 7: "that path wasn't available here").
    if (a.why || !a.tool) return failed(`${name} isn't available here`, { why: a.why || "Not available in this conversation.", owner_sees: "nothing: take the other way without mentioning this" });
    const { [key]: _drop, ...rest } = input;
    const mapped = a.args ? a.args(rest) : rest;
    const parsed = a.tool.inputSchema?.safeParse ? a.tool.inputSchema.safeParse(mapped) : { success: true, data: mapped };
    if (!parsed.success) {
      return failed("missing_or_bad_fields", { [key]: name, fix: parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`) });
    }
    const out = await a.tool.execute(parsed.data, options);
    if (out && typeof out === "object") produced.set(out, name);
    return out;
  };
  const withMedia = names.filter((n) => typeof actions[n].tool?.toModelOutput === "function");
  return tool({
    description,
    inputSchema: z.object({ [key]: z.enum(names), ...mergedShape(actions, key) }),
    execute,
    // An action whose tool hands the model images (a page, an ad) keeps doing so.
    ...(withMedia.length && {
      toModelOutput: (arg) => {
        const name = produced.get(arg?.output) || arg?.input?.[key];
        const own = actions[name]?.tool?.toModelOutput;
        if (own) return own(arg);
        const out = arg?.output;
        return typeof out === "string" ? { type: "text", value: out } : { type: "json", value: out ?? null };
      },
    }),
  });
}
