// One-off: the three headshots beside the testimonials in the "For founders who"
// band.
//
// ⚠️ THESE PEOPLE DO NOT EXIST, AND UNLIKE THE SHOWCASE ROW THEY SIT NEXT TO A
// QUOTE. The four faces in gen-showcase-assets.mjs carry a role and a kind of
// business and no words; these carry an attributed testimonial, one of which
// states a 2.5x ROAS. That is a knowing call by the site's owner, recorded here
// so nobody later assumes these are photographs of customers. Swap in real
// customer photos at the same paths the day there are any and nothing else has
// to change.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-review-faces.mjs
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImage } from "@/services/fal/generateImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();

// ⚠️ 256px, NOT THE 1024px FAL RETURNS. These render in a 36px circle, so the
// raw generation is 28x the pixels anyone sees and lands at ~1.4MB each — 4.2MB
// of landing page for three thumbnails. The four showcase faces already on the
// page are 256px and 5-8KB, and this exists so these three match them instead of
// quietly making the page four megabytes heavier. 256 is still ~3.5x the render
// size, which covers a 2x display with room to spare.
const SIZE = 256;
const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(SIZE, SIZE, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  saved ${rel}  ${(raw.length / 1024).toFixed(0)}KB -> ${(out.length / 1024).toFixed(0)}KB`);
};

// ⚠️ SEVEN DIFFERENT PEOPLE ON ONE PAGE. Four faces already ship in the showcase
// row — a white woman in her mid thirties, a man in his forties with a greying
// beard and glasses, a Black woman in her late twenties, an East Asian man in
// his early thirties — and these three scroll past in the same session. They are
// varied against that set on purpose, because a page of near-identical headshots
// reads as stock even when each one alone does not.
//
// The three here are an Asian woman, a white man and an Indian woman. The quotes
// they sit under are not gendered and name no one, so the cast is a free choice;
// what is not free is that it has to differ from the four above.
//
// ⚠️ THE HOUSE STYLE IS A PHONE SNAPSHOT NOW, NOT A STUDIO HEADSHOT, AND THAT IS
// THE WHOLE POINT OF THIS PASS. The first set asked for "soft window light,
// plain background, shallow depth of field, shot on 85mm" and got exactly that:
// seven evenly-lit people in blazers against seamless backdrops, i.e. the visual
// signature of stock photography and of AI headshot apps. On a page whose entire
// argument is that real owner-operators use this, a row of corporate portraits
// reads as bought, and a reader who clocks one as generated stops believing the
// quote beside it.
//
// So the brief inverts the four cues that make a picture look professional:
// everyday indoor light instead of a soft key, a real room instead of a backdrop,
// everything in focus instead of a blown-out background, and framing a friend
// would give you instead of a photographer. Ordinary clothes do the rest.
//
// ⚠️ WRITTEN AS THINGS PRESENT, NOT AS THINGS FORBIDDEN. "Plain t-shirt in a
// kitchen under a ceiling light" gets an amateur photo; "not a studio headshot,
// no bokeh" puts a studio and bokeh in the prompt and frequently summons both.
//
// ⚠️ AMATEUR, NOT BAD. These land in a 36px circle, so heavy grain, motion blur
// or a face at the edge of frame turn to mush at render size — the picture has
// to read as a person first and as a snapshot second. Keep the face large and
// let the light, the room and the clothes carry it.
//
// ⚠️ SYMMETRY IS THE TELL, AND IT SURVIVES EVERYTHING ELSE. The second pass got
// the light, the room and the clashing clothes right and one of the three still
// read as generated on sight: head dead-centre, the kitchen receding evenly on
// both sides, the ceiling bulb directly behind his skull like a halo, and a
// blank stare down the lens. Every one of those is a composition a person would
// have to work to achieve by accident. A friend taking your picture stands a bit
// to one side, catches you turned, and puts the window wherever the window is.
//
// So the brief now specifies the ASYMMETRY explicitly — off to one side of the
// frame, turned, light from one direction, one wall doing something different
// from the other. "Roughly centred" was the instruction that caused this; it is
// gone.
//
// ⚠️ "HEAD AND SHOULDERS FILL THE FRAME" IS DOING TWO JOBS. It holds the face
// big enough to survive the crop, and it is what stopped the model handing back
// a picture of a phone TAKING the photo — the first run at "snapshot taken by a
// coworker" returned a camera app with its shutter button and PHOTO / PORTRAIT
// tabs rendered across the bottom of the image. Describing the crop leaves no
// room for the interface.
//
// ⚠️ THREE DIFFERENT SHIRTS, NAMED. Left to "a plain t-shirt" the model put all
// three of them in the same heather grey, which undoes the point of casting
// three different people — a row of strangers in matching shirts reads as one
// shoot, which is the stock look coming back in through the wardrobe.
//
// ⚠️ THE CLOTHES AND THE WALL ARE NAMED SEPARATELY AND THEY CLASH ON PURPOSE.
// This was the last thing still giving the set away, and it is subtle: asked for
// "a t-shirt" in front of "a painted wall", the model harmonises. It picks a top
// that sits in the same family as the room and a hair colour that agrees with
// both, and the result is a person who looks STYLED for the background they are
// standing in. Nobody dresses to match their own kitchen. A coral top against a
// blue-grey wall, maroon against mustard cabinets — the discord is not a
// stylistic preference, it is the single strongest signal that a photograph was
// taken rather than produced.
//
// Each brief also leans toward its own quote: the sun-care founder is outdoors-
// weathered, the skeptic is measured rather than beaming, the agency founder is
// direct. A face that contradicts the words beside it is what makes a testimonial
// card feel assembled.
const FACES = [
  [
    "suncare",
    "A casual photo of an Asian woman in her early thirties with straight black hair loose and slightly untidy, easy unforced smile, wearing a bright coral red t-shirt, standing in front of a pale blue-grey wall with a window frame off to one side, ordinary daylight, head and shoulders fill the frame, everything in focus.",
  ],
  [
    "skeptic",
    "A casual photo of a white man in his late thirties with short mousy brown hair, untidy, and a few days of stubble, a small closed-mouth smile as if mid-conversation, visible skin texture and pores, wearing a faded maroon hoodie, standing off to the right of the frame and turned slightly away, a kitchen doorway on one side of him and a mustard yellow cupboard on the other, daylight falling from one side, camera a little below eye level, head and shoulders fill the frame, everything in focus.",
  ],
  [
    "agency",
    "A casual photo of an Indian woman in her early forties with South Asian features and warm brown skin, dark wavy hair loosely tied back, a small gold stud in one nostril, direct confident expression, wearing a teal blue blouse, standing in front of a warm beige wall beside a brown wooden door, ordinary daylight, head and shoulders fill the frame, everything in focus.",
  ],
];

// ⚠️ `--only=agency` SO ONE FACE CAN BE REDONE WITHOUT RECASTING THE SET. These
// come back varied enough that two of three are usually right, and a blanket
// rerun to fix the third replaces the two that were already good — which is a
// slower way to never converge.
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;

for (const [key, prompt] of FACES) {
  if (only && !only.has(key)) continue;
  process.stdout.write(`headshot ${key} ... `);
  const r = await generateImage({ instruction: prompt, aspectRatio: "1:1" });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, `public/landing/reviews/${key}.webp`);
}
