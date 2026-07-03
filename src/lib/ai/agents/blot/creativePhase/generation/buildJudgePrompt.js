/**
 * buildJudgePrompt — the instruction for the creative judge (judgeCreative).
 *
 * The judge SEES the finished ad image and reads its copy + the brief it was
 * built to, then rules whether it clears the bar to spend real money. This is
 * the enforcement point for the no-slop / honest-failure contract: a weak ad is
 * left OPEN, never shipped. The bar is deliberately strict on the two things a
 * user can't fix after launch — an unfaithful product and visible slop — and
 * lenient on copy (the user edits copy in the form).
 *
 * Pure — returns a string. No IO.
 */

function line(label, value) {
  return value ? `${label}: ${value}` : null;
}

export function buildJudgePrompt({ angle = null, product = null, copy = null }) {
  const productName = product?.title || product?.name || null;
  const briefLines = [
    line("Product", productName),
    line("Angle", angle?.label),
    line("The reason this ad sells", angle?.buyer_reason),
    line("The hook it should lead with", angle?.hook),
  ].filter(Boolean);

  const primary = copy?.primary_texts?.[0]?.text || copy?.primary_text || null;
  const headline = copy?.headlines?.[0]?.text || copy?.headline || null;
  const copyLines = [line("Headline", headline), line("Primary text", primary)].filter(Boolean);

  return `You are a demanding creative director doing the final check before this ad spends real money. You are looking at the generated ad IMAGE. Be strict: a mediocre ad that runs wastes budget, and it is always better to leave a slot empty and retry than to ship a weak one.

THE BRIEF THIS AD WAS BUILT TO:
${briefLines.join("\n") || "(no brief captured)"}

THE COPY ON THIS AD:
${copyLines.join("\n") || "(no copy captured)"}

Judge the IMAGE on three things. The first two are HARD gates — a fail on either means the ad cannot run:

1. product_faithful — Is the REAL product present, recognizable, and undistorted? Fail if the product is missing, melted, warped, duplicated, has the wrong shape/proportions, or was clearly swapped for a different object. The product is the one thing that must be right.

2. no_slop — Is the image clean and professional, free of AI slop? Fail on gibberish or garbled text/watermarks/fake logos, extra or malformed limbs/fingers, warped geometry, nonsensical objects, muddy "AI shimmer", or a purposeless gradient background. A real ad, not a generation artifact.

3. executes_brief — Does the scene actually ARGUE this angle, or is it a generic hero shot that could sell anything? A soft gate: only fail if the image is clearly off-brief or off-message, not merely if it is safe.

Also note (does NOT gate the image — copy is editable):
- copy_ok — Does the copy lead with the intended hook, sound human, and avoid mechanical filler?

If anything fails, give ONE concrete, actionable fix_hint the next generation should apply (e.g. "show the product upright and in full, centered" or "drop the text overlay, it came out garbled"). Keep it to one sentence.`;
}
