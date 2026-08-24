// One-off: every generated asset the landing showcase needs.
//
// The point of the ads chain below is that it is a REAL chain. The competitor ad
// is generated first, the seller's own product photo second, and the finished ad
// is an image-to-image edit that takes BOTH as references — which is exactly the
// path the product runs when someone drags a competitor ad into chat and tags
// their product. Faking that with three unrelated pictures would have shown a
// "before" and an "after" that had nothing to do with each other.
import fs from "node:fs";
import path from "node:path";
import { generateImage } from "@/services/fal/generateImage";
import { editImage } from "@/services/fal/editImage";

const ROOT = process.cwd();
const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.from(await (await fetch(url)).arrayBuffer()));
  console.log("  saved", rel);
};

// ── Headshots ──────────────────────────────────────────────────────────────
// Deliberately varied in age, gender and background: four operators in a row is
// the community signal, and four versions of the same person is not one.
const FACES = [
  ["skincare", "A natural professional headshot of a woman in her mid thirties with shoulder-length dark hair, warm friendly expression, soft window light, plain warm-grey studio background, shallow depth of field, shot on 85mm."],
  ["coffee", "A natural professional headshot of a man in his forties with a short greying beard and glasses, relaxed confident expression, soft window light, plain warm-beige background, shallow depth of field, shot on 85mm."],
  ["eyewear", "A natural professional headshot of a Black woman in her late twenties with short natural curls, bright open smile, soft window light, plain sage-grey background, shallow depth of field, shot on 85mm."],
  ["footwear", "A natural professional headshot of an East Asian man in his early thirties with short dark hair, calm approachable expression, soft window light, plain warm-white background, shallow depth of field, shot on 85mm."],
];

for (const [key, prompt] of FACES) {
  process.stdout.write(`headshot ${key} ... `);
  const r = await generateImage({ instruction: prompt, aspectRatio: "1:1" });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, `public/landing/showcase/faces/${key}.webp`);
}

// ── The ads chain ──────────────────────────────────────────────────────────
process.stdout.write("competitor ad ... ");
const comp = await generateImage({
  needsText: true,
  aspectRatio: "4:5",
  instruction:
    "A finished Facebook feed ad creative, 4:5 portrait, for a running shoe brand. Top third is a solid deep navy band with bold white sans-serif headline text reading \"BUILT FOR MILE 20.\" on two lines. The middle is a photograph of a bright coral running shoe on wet asphalt at dawn, angled three-quarter view. Two small white pill-shaped badges float over the photo reading \"CARBON PLATE\" and \"7.2 OZ\". At the bottom a wide rounded coral button with white text reading \"SHOP THE RUNNER\". Clean commercial advertising layout, crisp text, high contrast.",
});
if (!comp.ok) throw new Error(comp.error);
console.log("ok");
await save(comp.url, "public/landing/showcase/ads/competitor.webp");

process.stdout.write("seller product photo ... ");
const product = await generateImage({
  aspectRatio: "1:1",
  instruction:
    "A plain product photo taken by a small business owner: a single sage-green and cream trail running shoe, three-quarter view, sitting on a white seamless backdrop, even soft lighting, slightly casual framing, no props, no text, no logos.",
});
if (!product.ok) throw new Error(product.error);
console.log("ok");
await save(product.url, "public/landing/showcase/ads/product.webp");

// Reference order matters: the ad to copy first, the product to feature second.
const REBUILD =
  "Rebuild the advertisement in the first image using the shoe from the second image. Keep the same layout exactly: a solid colour band across the top holding a two-line bold headline, the shoe photographed on wet asphalt at dawn in the middle, two small floating pill badges over the photo, and a wide rounded button at the bottom. Replace the coral shoe with the sage-green and cream trail shoe from the second image, keeping its shape, colours and details faithful. Change the colour scheme from navy and coral to deep forest green and warm cream. The headline reads \"BUILT FOR MILE 20.\" on two lines. The badges read \"TRAIL GRIP\" and \"8.1 OZ\". The button reads \"SHOP THE TRAIL\".";

for (const [file, extra] of [
  ["build-1.webp", " Use a wider crop with more asphalt visible under the shoe."],
  ["build-2.webp", " Fill the frame with the shoe so it reads clearly at small sizes."],
]) {
  process.stdout.write(`rebuild ${file} ... `);
  const r = await editImage({
    imageUrls: [comp.url, product.url],
    instruction: REBUILD + extra,
    needsText: true,
    aspectRatio: "4:5",
  });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, `public/landing/showcase/ads/${file}`);
}
console.log("done");
