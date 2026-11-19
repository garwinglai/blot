/**
 * The brief for redoing one ad on a draft (reviseAd), kept apart so the writer's briefs can read it
 * without importing the writer. Pure.
 */
const PART_NAMES = { picture: "the picture", words: "the words on the image", headline: "the headline", primary_text: "the primary text", description: "the description", cta: "the button" };

/** The ad as it runs now, in the lines the writer reads. Pure. */
export function currentAdLines({ argument, words, picture, headline, primaryText, description }) {
  return [
    `Argues: ${argument || "(not recorded)"}`,
    `Words on the image: ${words ? `"${words}"` : "none"}`,
    picture ? `Picture: ${picture}` : "Picture: none written yet",
    `Headline: ${headline || ""}`,
    `Primary text: ${primaryText || ""}`,
    `Description: ${description || ""}`,
  ].join("\n");
}

/**
 * "You decide" is a new take, not a polish (regenerate trial 2026-10-02: handed the call, the writer
 * redrew the same phone card with the same three rows, a little cleaner).
 */
const leftToYou = (parts) => (parts.includes("picture")
  ? "They left it to you: give it a clearly different take on the same argument, a new picture idea (another moment, scene or kind of picture), the one you would bet their money on."
  : "They left it to you: write those parts a new way, the way you would if this were your money.");

/**
 * The entire ad, what it argues included (owner call 2026-10-02: "Entire ad" on the Regenerate
 * picker reopens the angle; a single part never does).
 */
const wholeAd = (ownerSaid) => "The owner wants the entire ad redone, what it argues included. "
  + (ownerSaid
    ? "Do what they asked: argue what they named, or, if they kept the argument, make a completely fresh ad for it."
    : "They left it to you: argue a reason to buy that neither this ad nor any of the campaign's other ads argue, the one you would bet their money on."
      + " The same reason told through a new picture, a new moment or new words is the same bet, and the campaign would pay to test it twice.")
  + " Write all of it new: the argument, the picture, the words on it and the copy. Send back the whole ad.";

/** [THIS STEP] for a redo. Pure. */
export function reviseBrief({ current, parts = [], otherAds = [], old = false, ownerSaid = false }) {
  const named = parts.map((p) => PART_NAMES[p] || p);
  const job = parts.includes("angle") ? wholeAd(ownerSaid) : old
    ? "It was made before you wrote ads whole, so it has no picture of its own. Write it whole: keep what it argues, and make the picture, the words on it and the copy yours."
    : `The owner wants ${named.join(", ") || "it"} redone. ${ownerSaid ? "Do what they asked." : leftToYou(parts)}`
      + " Keep what it argues. Everything they did not ask about stays exactly as it is, word for word, unless leaving it would make the ad say two different things. Send back the whole ad.";
  return [
    "You are the creative director at the best performance ad shop in the world. This client is paying you to make Meta feed ads you would genuinely bet their money on.",
    `ONE AD OF THIS CAMPAIGN, AS IT IS NOW:\n${current}`,
    otherAds.length ? `THE CAMPAIGN'S OTHER ADS (this one stays a different bet from them):\n${otherAds.join("\n")}` : null,
    job,
  ].filter(Boolean).join("\n\n");
}

