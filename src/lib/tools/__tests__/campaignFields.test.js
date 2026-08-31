import { describe, it, expect } from "vitest";
import {
  CAMPAIGN_FIELDS,
  FIELD_GROUPS,
  coerceField,
  fieldsForObjective,
  typedFieldsForObjective,
  validateCampaignInput,
} from "../campaignFields";
import { OBJECTIVE_KEYS } from "../intake";
import { RESULT_FIELD } from "../campaignMath";

describe("the field set", () => {
  it("puts every field in a group that renders", () => {
    const groups = new Set(FIELD_GROUPS.map((g) => g.key));
    for (const field of CAMPAIGN_FIELDS) {
      expect(groups.has(field.group), `${field.key} is in group "${field.group}"`).toBe(true);
    }
  });

  it("has no duplicate keys", () => {
    const keys = CAMPAIGN_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("scopes every field to objectives that exist", () => {
    for (const field of CAMPAIGN_FIELDS) {
      for (const objective of field.objectives || []) {
        expect(OBJECTIVE_KEYS, `${field.key} names "${objective}"`).toContain(objective);
      }
    }
  });

  /**
   * ⚠️ THE ECONOMICS FIELDS WERE REMOVED ON PURPOSE (see the file header), so
   * their return should be a deliberate decision rather than a quiet re-add. If
   * this fails, the profit read is back on — which means diagnoseCampaign's
   * prompt and the campaign page's copy both need to stop saying it cannot
   * compute a break-even.
   */
  it("asks for no economics, so the tool never implies a profit verdict", () => {
    const keys = CAMPAIGN_FIELDS.map((f) => f.key);
    for (const gone of ["unit_price", "margin_pct", "close_rate_pct", "deal_value", "margin_pct_leads"]) {
      expect(keys, gone).not.toContain(gone);
    }
    expect(FIELD_GROUPS.map((g) => g.key)).not.toContain("economics");
  });

  it("asks every objective for the result it is actually judged on", () => {
    for (const objective of OBJECTIVE_KEYS) {
      const keys = fieldsForObjective(objective).map((f) => f.key);
      expect(keys, objective).toContain(RESULT_FIELD[objective]);
    }
  });

  /**
   * ⚠️ A CSV SUBMISSION STILL HAS TO CARRY THE CAMPAIGN'S SHAPE. Days running,
   * daily budget, where the budget sits and how many ad sets there are decide the
   * learning-phase read, and a Meta export contains none of them — so they have
   * to survive the "hide what the CSV supplies" filter.
   */
  it("still types the shape fields when a CSV supplies the delivery numbers", () => {
    for (const objective of OBJECTIVE_KEYS) {
      const typed = typedFieldsForObjective(objective).map((f) => f.key);
      for (const shape of ["days_running", "daily_budget", "budget_level", "ad_sets", "ads"]) {
        expect(typed, `${objective} / ${shape}`).toContain(shape);
      }
      // And never asks by hand for something the export carries.
      expect(typed).not.toContain("spend");
      expect(typed).not.toContain("impressions");
    }
  });
});

describe("coerceField", () => {
  const money = { key: "spend", label: "Total spent", type: "money", min: 0, required: true };
  const count = { key: "ads", label: "Ads", type: "number", min: 1, required: true };

  it("reads what people actually paste", () => {
    // Refusing "$1,240" as "not a number" is a form being pedantic about
    // something it can obviously understand.
    expect(coerceField(money, "$1,240.50").value).toBe(1240.5);
    expect(coerceField(money, " 1240.50 ").value).toBe(1240.5);
    expect(coerceField({ ...money, type: "percent" }, "55%").value).toBe(55);
  });

  it("rounds a count rather than refusing it", () => {
    expect(coerceField(count, "3.4").value).toBe(3);
  });

  it("names the field when something is missing or wrong", () => {
    expect(coerceField(money, "").error).toContain("Total spent");
    expect(coerceField(money, "abc").error).toContain("Total spent");
    expect(coerceField(count, "0").error).toContain("Ads");
  });

  it("lets an optional field be blank", () => {
    expect(coerceField({ ...money, required: false }, "").value).toBeNull();
  });

  it("checks a choice against its own options", () => {
    const choice = {
      key: "budget_level",
      label: "Budget is set",
      type: "choice",
      required: true,
      options: [{ value: "cbo" }, { value: "abo" }],
    };
    expect(coerceField(choice, "cbo").value).toBe("cbo");
    expect(coerceField(choice, "nonsense").error).toBeTruthy();
  });
});

describe("validateCampaignInput", () => {
  const sales = {
    days_running: 21,
    daily_budget: 100,
    budget_level: "abo",
    ad_sets: 5,
    ads: 10,
    spend: 2100,
    impressions: 300000,
    link_clicks: 3000,
    purchases: 70,
    revenue: 4200,
  };

  it("accepts a complete sales submission", () => {
    const { values, error } = validateCampaignInput("sales", sales);
    expect(error).toBeUndefined();
    expect(values.spend).toBe(2100);
    expect(values.budget_level).toBe("abo");
  });

  it("refuses one with a required field missing", () => {
    const { error } = validateCampaignInput("sales", { ...sales, purchases: "" });
    expect(error).toContain("Purchases");
  });

  /**
   * ⚠️ ONLY THIS OBJECTIVE'S FIELDS COME BACK. Leftovers from an objective the
   * visitor changed their mind about would attach a lead-gen number to an
   * ecommerce campaign.
   */
  it("returns only the fields this objective asks for", () => {
    const { values } = validateCampaignInput("sales", { ...sales, leads: 40, installs: 9 });
    expect(values).not.toHaveProperty("leads");
    expect(values).not.toHaveProperty("installs");
  });

  it("lets frequency be left out", () => {
    const { values, error } = validateCampaignInput("sales", sales);
    expect(error).toBeUndefined();
    expect(values.frequency).toBeNull();
  });
});
