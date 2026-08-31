"use client";

import { useState } from "react";
import { OBJECTIVE_OPTIONS, TOOL_BY_KEY } from "@/lib/tools/intake";
import ToolIntake from "./ToolIntake";
import ChoiceGroup from "./ChoiceGroup";

const tool = TOOL_BY_KEY.landing_page;

/**
 * ⚠️ ONE URL FIELD, NOT TWO. This form used to ask for the website and then,
 * optionally, "the page to read" — two boxes for what is nearly always the same
 * address, where the second one's most common correct answer was to leave it
 * blank. Whatever they paste in the one remaining field IS the page Blot opens,
 * so somebody who wants a specific product or service page read simply pastes it.
 *
 * ⚠️ THE IDENTITY READ STILL GOES TO THE HOMEPAGE, and that is what makes one
 * field safe. runFreeTool derives the business context from the ORIGIN of this
 * URL, so a deep link gets its business read from acme.com while the audit reads
 * acme.com/products/serum. Without that split, the audit's match check would be
 * comparing the page against a description written from the same page — proving
 * only that the page agrees with itself, which is the exact failure
 * readBusinessIdentity was introduced to prevent.
 *
 * ⚠️ THE OBJECTIVE IS OPTIONAL HERE AND REQUIRED ON THE OTHER TWO, which is not
 * an inconsistency. A page can be read on its own terms — the audit works out
 * what the page is FOR from the page and the business, and it is deliberately
 * told to decide that from those rather than from the objective, because the
 * objective is what Meta optimizes and not what the page does. Knowing what
 * traffic is being sent sharpens the read; not knowing it does not break it.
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
