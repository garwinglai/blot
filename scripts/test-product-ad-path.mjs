// A/B harness: does the PRODUCT path produce ads as good as the landing gallery?
//
// The gallery (gen-gallery.mjs) used the real prompt writer and the real model,
// but it skipped three production stages and hand-picked the flattering ones:
//
//   1. `registerForAdIndex` — production ASSIGNS the shot by rotating the
//      business type's register list by ad index. The gallery cherry-picked the
//      twelve most photogenic registers, so it never had to show what ad 3 of a
//      real build looks like when the rotation hands it `studio packshot`.
//   2. `renderCreative` — the single door, bypassed in favour of a direct
//      generateImage call.
//   3. `renderCreativeChecked` — the vision defect gate and its one reroll.
//
// This runs a full set the way a campaign build does: rotation for the shot,
// renderCreativeChecked for the render. If the output is materially worse than
// the gallery, the gallery is a showreel and the product needs work. If it is
// the same or better, the gallery is honest and we can say so.
//
// ⚠️ IT STOPS SHORT OF generateOneCreative ITSELF, and that is a real limit on
// what this proves. That function also writes the ad copy, resolves the brand
// kit, builds product seeds and attaches the advertiser's logo, and it needs a
// supabase ctx and a real user to do any of it. What is reproduced here is the
// part the gallery SKIPPED — shot assignment and the gate — held against the
// same briefs, so the comparison isolates the delta rather than re-testing the
// whole pipeline. A real build additionally passes a logo as a reference image,
// which routes it through editImage instead of text-to-image.
//
// Run: npx vite-node --config vitest.config.js scripts/test-product-ad-path.mjs [--ads=4]
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import {
  resolveBusinessType,
  registerNamesForBusinessType,
} from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { registerForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import { GALLERY_BRIEFS } from "./gallery-briefs.mjs";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const OUT = "public/landing/gallery/_producttest";

const adsArg = process.argv.find((a) => a.startsWith("--ads="));
const ADS_PER_BUSINESS = adsArg ? Number(adsArg.slice(6)) : 4;

// One ecommerce and one local_service brief, reused verbatim from the gallery so
// the ONLY variables are shot assignment and the gate. Picking a third would add
// cost without adding a comparison.
const SUBJECTS = ["cookware-demo", "hvac-work"].map(
  (id) => GALLERY_BRIEFS.find((b) => b.id === id),
);

// ⚠️ THE GATES ARE SET THE WAY A REAL BUILD SETS THEM, NOT THE WAY THE GALLERY
// DID. The gallery forced allowPersonIdentity false because an invented
// practitioner on our own landing page is a person who does not exist being
// presented as somebody's tradesman. A real advertiser who has said yes to
// generated people gets it true, and that changes the rotation — "the person"
// re-enters the local_service list and shifts every index after it. Testing with
// the gallery's setting would quietly test the gallery's rotation again.
const GATE_OPTS = { allowPersonIdentity: true, allowTestimonial: false, allowProof: true };

const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(760, 950, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
  fs.writeFileSync(abs, out);
};

const results = [];

for (const brief of SUBJECTS) {
  const businessType = resolveBusinessType({
    industry: brief.business.industry,
    description: brief.business.description,
    hasProductPhoto: false,
  });
  const menu = registerNamesForBusinessType(businessType, GATE_OPTS);
  console.log(`\n=== ${brief.id} → businessType "${businessType}" ===`);
  console.log(`    rotation: ${menu.join(" | ")}`);

  // ⚠️ SIBLINGS ACCUMULATE, because a real build passes them. Each ad's brief
  // carries one-line summaries of the ads already directed, and it is the main
  // thing stopping four ads in a set from landing on the same idea. Running the
  // ads independently would make the set look more varied than production does.
  const siblings = [];

  for (let adIndex = 0; adIndex < ADS_PER_BUSINESS; adIndex += 1) {
    const register = registerForAdIndex(adIndex, businessType, GATE_OPTS);
    process.stdout.write(`  ad ${adIndex} [${register}] ... `);

    const direction = await artDirectAd({
      product: brief.product || null,
      business: brief.business,
      angle: brief.angle,
      headline: brief.headline,
      callouts: brief.callouts || [],
      cta: brief.cta,
      brand: brief.brand,
      assignedRegister: register,
      siblingDirections: siblings.slice(),
      productImageUrls: [],
      brandMark: null,
      frameShape: "square",
      ...GATE_OPTS,
    });

    if (!direction?.prompt) {
      console.log("ART DIRECTION FAILED");
      results.push({ id: brief.id, adIndex, register, failed: "art_direction" });
      continue;
    }
    if (direction.summary) siblings.push(direction.summary);

    const r = await renderCreativeChecked({
      advertiser: null,
      headline: brief.headline,
      meter: null,
      renderArgs: {
        intent: "scene",
        approvedPrompt: direction.prompt,
        imageUrls: [],
        ctx: null,
        aspectRatio: brief.aspect,
        needsText: true,
        destination: { kind: "raw" },
      },
    });

    if (!r?.ok || !r?.url) {
      console.log(`RENDER FAILED — ${r?.error || "no url"}`);
      results.push({ id: brief.id, adIndex, register, failed: "render" });
      continue;
    }

    const file = `${OUT}/${brief.id}-${adIndex}-${register.replace(/[^a-z0-9]+/gi, "_")}.webp`;
    await save(r.url, file);

    const defects = r.inspection?.defects || [];
    console.log(
      `ok  gate=${r.inspection ? (r.inspection.usable ? "clean" : "DEFECT") : "not run"}`
      + `${defects.length ? ` (${defects.join(", ")})` : ""}`
      + `${r.retried ? "  REROLLED" : ""}`,
    );
    results.push({
      id: brief.id, adIndex, register, file,
      gateRan: Boolean(r.inspection),
      usable: r.inspection?.usable ?? null,
      defects,
      retried: Boolean(r.retried),
      notes: r.inspection?.notes || null,
    });
  }
}

fs.mkdirSync(path.join(ROOT, OUT), { recursive: true });
fs.writeFileSync(path.join(ROOT, OUT, "results.json"), JSON.stringify(results, null, 2) + "\n");

const built = results.filter((r) => r.file);
const flagged = built.filter((r) => r.usable === false);
console.log(`\n${built.length}/${results.length} rendered`);
console.log(`gate flagged ${flagged.length}, rerolled ${built.filter((r) => r.retried).length}`);
if (flagged.length) {
  flagged.forEach((f) => console.log(`  ${f.id} ad ${f.adIndex} [${f.register}]: ${f.defects.join(", ")}`));
}
