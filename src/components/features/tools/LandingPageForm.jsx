"use client";

import { useState } from "react";
import { OBJECTIVE_OPTIONS, TOOL_BY_KEY } from "@/lib/tools/intake";
import ToolIntake from "./ToolIntake";
import ChoiceGroup from "./ChoiceGroup";

const tool = TOOL_BY_KEY.landing_page;

/**
 * One URL field, not two: whatever is pasted in is the page Blot opens, so
 * somebody who wants a specific product or service page read pastes that.
 *
 * The identity read still goes to the homepage: runFreeTool derives business
 * context from the origin of this URL, so a deep link gets its business read
 * from acme.com while the audit reads acme.com/products/serum. Without that
 * split, the audit's match check would compare the page against a
 * description written from the same page, proving only that the page agrees
 * with itself.
 *
 * The objective is optional here and required on the other two tools, which
 * is not an inconsistency: the audit works out what the page is for from the
 * page and the business, deliberately not from the objective, since the
 * objective is what Meta optimizes, not what the page does.
 */
export default function LandingPageForm() {
  const [objective, setObjective] = useState("");

  return (
    <ToolIntake
      tool={tool}
      values={{ objective }}
      extraValid
      // The one field is the landing page here, so it is labelled as one. On the
      // other two tools the same box really is just "your website", and calling
      // it a landing page there would ask for something they are not being asked
      // for.
      websiteLabel="Your landing page"
      websitePlaceholder="acme.com/products/serum"
      buildBody={({ email, website, values }) => ({
        email,
        website,
        objective: values.objective || null,
      })}
    >
      <ChoiceGroup
        label="What are you sending traffic here for? (optional)"
        options={OBJECTIVE_OPTIONS}
        value={objective}
        onChange={setObjective}
      />
    </ToolIntake>
  );
}
