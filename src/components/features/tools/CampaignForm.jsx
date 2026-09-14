"use client";

import { useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui";
import { OBJECTIVE_OPTIONS, TOOL_BY_KEY } from "@/lib/tools/intake";
import { FIELD_GROUPS, coerceField, typedFieldsForObjective } from "@/lib/tools/campaignFields";
import ToolIntake from "./ToolIntake";
import ChoiceGroup from "./ChoiceGroup";

const tool = TOOL_BY_KEY.campaign;

const PLACEHOLDER = {
  money: "0.00",
  percent: "0",
  decimal: "0.0",
  number: "0",
};

/**
 * The export is required, with no type-it-in path: somebody without an
 * export to hand cannot use this tool at all, a deliberate trade against hand
 * typed spend and impressions being the easiest place to fat finger a zero.
 *
 * What remains typed is exactly what Meta does not export: how long it has
 * run, the daily budget, where that budget sits, and how many ad sets and ads
 * there are. Those five decide the learning-phase read for a campaign under
 * three weeks old, and no CSV carries them.
 */
export default function CampaignForm() {
  const [objective, setObjective] = useState("");
  const [values, setValues] = useState({});
  const [csv, setCsv] = useState(null);
  const [csvError, setCsvError] = useState(null);
  const inputRef = useRef(null);

  // The export supplies every `csv: true` field, so the form only ever asks for
  // the rest. `typedFieldsForObjective` is the same filter the API validates
  // against, which is what stops the two disagreeing about what is required.
  const visible = useMemo(() => (objective ? typedFieldsForObjective(objective) : []), [objective]);

  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));

  const complete = visible.every((f) => {
    const { error } = coerceField(f, values[f.key]);
    return !error;
  });

  function pickCsv(file) {
    setCsvError(null);
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setCsvError("That CSV is over 2MB. Export a single campaign rather than the whole account.");
      return;
    }
    setCsv(file);
  }

  return (
    <ToolIntake
      tool={tool}
      values={{ objective, values, csv }}
      extraValid={!!csv && !!objective && complete}
      buildBody={({ email, website, values: v }) => {
        // Only the fields this objective actually asks for travel. Sending the
        // leftovers from an objective the visitor changed their mind about is how
        // a close rate ends up attached to an ecommerce campaign.
        const metrics = {};
        for (const field of typedFieldsForObjective(v.objective)) {
          const raw = v.values[field.key];
          if (raw !== undefined && raw !== "") metrics[field.key] = raw;
        }

        // Always multipart now: the export is required, so there is no JSON path.
        const form = new FormData();
        form.append("email", email);
        form.append("website", website);
        form.append("file", v.csv);
        form.append("payload", JSON.stringify({ objective: v.objective, metrics }));
        return form;
      }}
    >
      {/* Always visible, and first: the fields below genuinely depend on the
          objective (a sales campaign asks for margin, a lead campaign for
          close rate), but the CSV's columns are the same whichever objective
          is picked, so gating it behind that choice would hide the fastest
          path through the form behind an unrelated question. */}
      <div>
        <span className="block text-sm font-medium text-slate">Ads Manager export</span>
        <p className="mt-1 text-xs text-slate">Export your campaign data from Meta and drop it here.</p>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pickCsv(e.dataTransfer.files?.[0]);
          }}
          className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-slate/70 px-4 py-3"
        >
          <span className="text-sm text-slate">{csv ? csv.name : "No file"}</span>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="text-sm font-medium text-ink underline underline-offset-2 hover:text-slate"
          >
            {csv ? "Change" : "Choose a CSV"}
          </button>
          {csv && (
            <button
              type="button"
              onClick={() => setCsv(null)}
              className="text-sm text-slate underline underline-offset-2 hover:text-ink"
            >
              Remove
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv,application/vnd.ms-excel"
            className="hidden"
            onChange={(e) => pickCsv(e.target.files?.[0])}
          />
        </div>
        {csvError && <p className="mt-2 text-sm text-apricot">{csvError}</p>}
      </div>

      <ChoiceGroup
        label="What is this campaign optimizing for?"
        options={OBJECTIVE_OPTIONS}
        value={objective}
        onChange={(next) => {
          setObjective(next);
          // Cleared on change: switching objectives leaves stale numbers behind
          // for fields the new objective never asks about.
          setValues({});
        }}
      />

      {objective && (
        <>
          {FIELD_GROUPS.map((group) => {
            const groupFields = visible.filter((f) => f.group === group.key);
            if (!groupFields.length) return null;

            return (
              <div key={group.key}>
                <h3 className="text-sm font-medium text-ink">{group.title}</h3>

                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {groupFields.map((field) =>
                    field.type === "choice" ? (
                      <div key={field.key} className="sm:col-span-2">
                        <ChoiceGroup
                          label={field.label}
                          options={field.options}
                          value={values[field.key] || ""}
                          onChange={(v) => set(field.key, v)}
                        />
                      </div>
                    ) : (
                      <div key={field.key}>
                        <Input
                          label={field.label}
                          inputMode="decimal"
                          placeholder={PLACEHOLDER[field.type] || "0"}
                          value={values[field.key] ?? ""}
                          onChange={(e) => set(field.key, e.target.value)}
                        />
                      </div>
                    ),
                  )}
                </div>
              </div>
            );
          })}
        </>
      )}
    </ToolIntake>
  );
}
