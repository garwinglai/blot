// One-off: generate competitor-ad creatives for the landing showcase research
// panel. The old set was four dog photos, which locked that scene into one
// category and read as stock. Eyewear instead: a classic DTC vertical, visually
// distinct from the other three scenes (skincare, coffee, furniture).
import fs from "node:fs";
import path from "node:path";
import { generateImage } from "@/services/fal/generateImage";

const OUT = path.join(process.cwd(), "public/landing/research/eyewear");

// Three DIFFERENT ad archetypes, because the panel's argument is that you can
// see what shape a working ad takes. Three versions of the same shot would show
// nothing. Each names its own style so the grid reads as three brands, not one.
const ADS = [
  {
    file: "comp-lifestyle.webp",
    prompt:
      "A photorealistic Facebook feed ad creative, square 1:1. A woman in her early thirties on a sunlit city street wearing modern tortoiseshell acetate sunglasses, candid three-quarter portrait, shallow depth of field, warm golden-hour light, natural skin texture, editorial fashion photography. No text, no logos, no watermarks.",
  },
  {
    file: "comp-product.webp",
    prompt:
      "A photorealistic Facebook feed ad creative, square 1:1. A single pair of matte black rectangular sunglasses floating centred on a flat clay-terracotta background, crisp studio lighting, soft contact shadow beneath, minimal product photography, premium e-commerce look. No text, no logos, no watermarks.",
  },
  {
    file: "comp-ugc.webp",
    prompt:
      "A photorealistic user-generated-style phone photo, square 1:1. A man in his late twenties holding up two pairs of sunglasses toward the camera at arm's length inside a bright apartment, slightly imperfect framing, natural window light, authentic casual smartphone snapshot aesthetic. No text, no logos, no watermarks.",
  },
];

fs.mkdirSync(OUT, { recursive: true });

for (const ad of ADS) {
  process.stdout.write(`generating ${ad.file} ... `);
  const res = await generateImage({ instruction: ad.prompt, aspectRatio: "1:1" });
  if (!res.ok) {
    console.log(`FAILED: ${res.error}`);
    continue;
  }
  const bytes = Buffer.from(await (await fetch(res.url)).arrayBuffer());
  fs.writeFileSync(path.join(OUT, ad.file), bytes);
  console.log(`ok (${res.width}x${res.height}, ${(bytes.length / 1024).toFixed(0)}kb)`);
}
console.log("done ->", OUT);
