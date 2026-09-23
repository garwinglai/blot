/**
 * A software ad decides how the frame divides before it places anything in it — and it
 * decides that in ONE place.
 *
 * ⚠️ THE DIAGNOSIS, AND IT IS SPECIFIC TO SOFTWARE. A photograph of a jacket carries
 * no lettering, so a headline set over it competes with nothing. An interface is
 * already full of type — labels, buttons, column headers, its own headline — so a
 * headline on the same field is one typographic system laid over another. Dogfooded
 * 2026-09-09 against two live renders built from real product screenshots: both
 * pictures were good and both layouts were the same failure.
 *
 * ⚠️ THE MENU ALREADY HAD THE ANSWER AND IT KEPT LOSING. `colour field split` has sat
 * in OVERLAY_TREATMENTS the whole time, one structural option among sixteen mostly
 * non-structural ones, picked by a model that had already decided the shot. A rule
 * that competes inside a menu loses to a rule stated in the medium block — the same
 * lesson this pipeline has learned about registers, crops and finishes.
 *
 * ⚠️⚠️ AND THEN IT BECAME THE SECOND MENU DECIDING ONE THING, RECOMMENDING THE FAILURE.
 * This block grew four divisions of its own and closed by calling "one undivided field"
 * "the hardest and the best when the shot is framed for it". Live 2026-09-23, on a
 * software record, ad 0 came back as an undivided violet field carrying only a headline
 * and ad 1 as a side split. The owner rejected both — and both were this list's top two
 * entries. The shapes now live in FRAME_DIVISIONS, which is not gated on business type,
 * covers all four, adds the horizontal split and the banner no ad had ever been offered,
 * and ASSIGNS one per ad so a cohort cannot converge on the same one. What stays here is
 * the half that is about software rather than about layout.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";
import { FRAME_DIVISIONS } from "../frameworks";

const base = (industry, description) => ({
  business: { name: "Testco", industry, description, audience: "buyers" },
  product: { title: "Testco", description: "A thing" },
  angle: { label: "An angle", hook: "A hook", awareness: "solution_aware" },
  headline: "A hook",
  brand: { colors: { primary: [{ hex: "#5B3FC4" }] } },
});

const SAAS = base("B2B SaaS platform", "Project software for teams");
const APP = base("Mobile app", "A running app for iOS and Android");
const SHOP = base("Fashion & Apparel ecommerce", "Yoga clothing");
const SERVICE = base("Professional Services", "An event design studio");

const GROUND = /An interface is already full of its own type/;

describe("the reason is stated for software, because it is about software", () => {
  it("tells a SaaS advertiser why the headline needs a ground of its own", () => {
    expect(buildArtDirectorPrompt(SAAS)).toMatch(GROUND);
  });

  it("reaches an app advertiser too", () => {
    expect(buildArtDirectorPrompt(APP)).toMatch(GROUND);
  });

  it("closes on where the type goes, not on where it must not", () => {
    // A named prohibition summons the thing in these prompts, so the placement is stated
    // positively rather than by forbidding an overlap.
    expect(buildArtDirectorPrompt(SAAS))
      .toMatch(/the type sits on a flat colour that carries no interface, and the interface keeps its own words/);
  });

  it("says nothing about it to a clothing brand or a local service", () => {
    // A photograph has no competing type, and the reason would be false for one.
    expect(buildArtDirectorPrompt(SHOP)).not.toMatch(GROUND);
    expect(buildArtDirectorPrompt(SERVICE)).not.toMatch(GROUND);
  });
});

describe("the shapes still reach a software ad, from the one menu", () => {
  const out = buildArtDirectorPrompt(SAAS);

  /** The three shapes Meta Ad Library teardowns (Sept 2026) name for B2B software statics. */
  it("still offers the side split, the band and the wide margin", () => {
    expect(out).toMatch(/vertical split/i);
    expect(out).toMatch(/band of brand colour across the top/i);
    expect(out).toMatch(/bleeds off three edges and the type sits in the margin/i);
  });

  it("offers the whole menu, not a software-only subset", () => {
    for (const division of FRAME_DIVISIONS) expect(out, division).toContain(division);
    expect(buildArtDirectorPrompt(SHOP)).toContain(FRAME_DIVISIONS[0]);
  });

  /** ⚠️ ONE BLOCK DECIDES THIS. Two lists of divisions is two layers deciding. */
  it("does not put a second list of divisions in front of the model", () => {
    expect(out).not.toMatch(/Decide how the square DIVIDES/);
    expect(out).not.toMatch(/one undivided field/);
    expect(out.match(/HOW THE FRAME IS DIVIDED/g) || []).toHaveLength(1);
  });

  /**
   * ⚠️ THIS FILE HAS DRAWN ITS OWN INSTRUCTIONS BEFORE: "fills the frame with deliberate
   * weight and margin" came back as a white border, and "Progress bar" came back as the
   * words. So a division says what is ON each side, and never asks for a rule or a line.
   */
  it("names colour and content rather than geometry", () => {
    for (const division of FRAME_DIVISIONS) {
      for (const geometry of [/\bborder\b/i, /\bdivider\b/i, /\bstroke\b/i, /\b\d+%/]) {
        expect(division, division).not.toMatch(geometry);
      }
    }
  });
});
