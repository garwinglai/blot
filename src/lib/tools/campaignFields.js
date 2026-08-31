/**
 * What Blot needs to know about a campaign to say something worth reading.
 *
 * ⚠️ ONE DEFINITION, THREE CONSUMERS: the form renders from it, the API validates
 * against it, and the CSV parser maps Meta's headers onto it. A field added in
 * one place and forgotten in the other two is how an owner types a number into a
 * box that nothing ever reads.
 *
 * ⚠️ THERE ARE NO ECONOMICS FIELDS, AND THEIR ABSENCE IS A DECISION RATHER THAN
 * AN OVERSIGHT. Unit price, gross margin, close rate and deal value used to sit
 * here under a "What it is worth" heading, and they are the only way to compute a
 * break-even — which is the difference between "your cost per purchase is $30"
 * and "you are losing $3 on every sale". They were removed to shorten the form,
 * on the reasoning that margin is a number people either do not know offhand or
 * would rather not type into a free tool.
 *
 * ⚠️ THE CONSEQUENCE IS THAT THIS TOOL CANNOT ANSWER "AM I PROFITABLE", and the
 * prompt in diagnoseCampaign is written to lead with efficiency, the learning
 * phase and the funnel instead of opening on what it was not told. The
 * break-even math in campaignMath is intact and simply receives nothing; putting
 * these fields back is the only change needed to switch it on.
 */

/**
 * Every field, keyed. `group` decides where it renders, `objectives` decides
 * whether it renders at all.
 *
 * `csv: true` means a Meta export can supply it, so the CSV path hides it.
 * Everything without that flag is always asked, because Meta never exports it.
 */
export const CAMPAIGN_FIELDS = [
  // ── Shape: what the campaign IS. None of this is in an export. ──
  {
    key: "days_running",
    label: "Days running",
    group: "shape",
    type: "number",
    min: 1,
    required: true,
    // ⚠️ THIS PLUS THE BUDGET IS WHAT UNLOCKS THE LEARNING-PHASE READ, the single
    // most useful thing Blot can say about a campaign under three weeks old.
    // Without it every number is judged as though it were settled.
  },
  {
    key: "daily_budget",
    label: "Daily budget",
    group: "shape",
    type: "money",
    min: 1,
    required: true,
  },
  {
    key: "budget_level",
    label: "Budget is set",
    group: "shape",
    type: "choice",
    required: true,
    options: [
      { value: "cbo", label: "At the campaign level" },
      { value: "abo", label: "On each ad set" },
    ],
    // ⚠️ SCALING ADVICE INVERTS ON THIS. Telling someone to raise a specific ad
    // set's budget on a CBO campaign is advice they cannot follow.
  },
  { key: "ad_sets", label: "Ad sets", group: "shape", type: "number", min: 1, required: true },
  { key: "ads", label: "Ads", group: "shape", type: "number", min: 1, required: true },

  // ── Delivery: what the export gives you. ──
  { key: "spend", label: "Total spent", group: "delivery", type: "money", min: 0, required: true, csv: true },
  { key: "impressions", label: "Impressions", group: "delivery", type: "number", min: 0, required: true, csv: true },
  {
    key: "link_clicks",
    label: "Link clicks",
    group: "delivery",
    type: "number",
    min: 0,
    required: true,
    csv: true,
  },
  {
    key: "frequency",
    label: "Frequency",
    group: "delivery",
    type: "decimal",
    min: 0,
    required: false,
    csv: true,
  },
  {
    key: "reach",
    label: "People reached",
    group: "delivery",
    type: "number",
    min: 0,
    required: true,
    csv: true,
    objectives: ["awareness"],
  },

  // ── Results: the objective decides which one of these is even a question. ──
  { key: "purchases", label: "Purchases", group: "results", type: "number", min: 0, required: true, csv: true, objectives: ["sales"] },
  { key: "revenue", label: "Revenue", group: "results", type: "money", min: 0, required: true, csv: true, objectives: ["sales"] },
  { key: "leads", label: "Leads", group: "results", type: "number", min: 0, required: true, csv: true, objectives: ["leads"] },
  { key: "landing_page_views", label: "Landing page views", group: "results", type: "number", min: 0, required: true, csv: true, objectives: ["traffic"] },
  { key: "engagements", label: "Engagements", group: "results", type: "number", min: 0, required: true, csv: true, objectives: ["engagement"] },
  { key: "installs", label: "Installs", group: "results", type: "number", min: 0, required: true, csv: true, objectives: ["app"] },

];

/** The fields this objective actually asks for. */
export function fieldsForObjective(objective) {
  return CAMPAIGN_FIELDS.filter((f) => !f.objectives || f.objectives.includes(objective));
}

/** The ones the owner must type even when a CSV supplied the delivery numbers. */
export function typedFieldsForObjective(objective) {
  return fieldsForObjective(objective).filter((f) => !f.csv);
}

/**
 * ⚠️ TITLES ONLY. These group the fields; they do not explain them. The
 * explanatory blurbs that used to hang off each one were the same helper text
 * that came off the labels — if a field needs a sentence to be answerable, the
 * label is wrong.
 */
export const FIELD_GROUPS = [
  { key: "shape", title: "The campaign" },
  { key: "delivery", title: "What it did" },
  { key: "results", title: "What you got" },
];

/**
 * Coerce and check one submitted value.
 *
 * Returns `{ value }` or `{ error }`. Money arrives as dollars and leaves as
 * dollars; the conversion to cents happens once, at the edge of the analyzer,
 * rather than being scattered through the form.
 */
export function coerceField(field, raw) {
  if (raw === null || raw === undefined || raw === "") {
    return field.required ? { error: `${field.label} is needed.` } : { value: null };
  }

  if (field.type === "choice") {
    const ok = field.options.some((o) => o.value === raw);
    return ok ? { value: raw } : { error: `Pick one for ${field.label.toLowerCase()}.` };
  }

  // Strip what people actually paste: currency symbols, thousands separators,
  // percent signs, stray spaces. Refusing "$1,240" as "not a number" is a form
  // being pedantic about something it can obviously understand.
  const cleaned = String(raw).replace(/[$,%\s]/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return { error: `${field.label} should be a number.` };
  if (field.type === "number" && !Number.isInteger(n)) return { value: Math.round(n) };
  if (field.min != null && n < field.min) return { error: `${field.label} looks too low.` };
  if (field.max != null && n > field.max) return { error: `${field.label} looks too high.` };
  return { value: n };
}

/**
 * Validate a whole submission for one objective.
 *
 * ⚠️ CSV-SUPPLIED FIELDS ARE STILL VALIDATED. A parsed export can be missing a
 * column or carry a dash where a number should be, and a metric that silently
 * arrives as null produces a confident analysis of a campaign with no clicks.
 */
export function validateCampaignInput(objective, values = {}) {
  const out = {};
  for (const field of fieldsForObjective(objective)) {
    const { value, error } = coerceField(field, values[field.key]);
    if (error) return { error };
    out[field.key] = value;
  }
  return { values: out };
}
