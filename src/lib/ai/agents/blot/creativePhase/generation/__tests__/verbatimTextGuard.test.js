/**
 * Ads came back with the headline printed TWICE — overlapping and offset
 * ("Launch in 60 seconds" stacked on itself, "First campaign live in in minutes").
 *
 * The cause is the guard in artDirectAd. It checks whether the model already
 * worked the headline into its own prompt using a NORMALISED SUBSTRING match, so
 * when the model writes the words in a slightly different shape the match misses
 * and the guard appends the headline a second time. The prompt then contains the
 * string twice, and an image model handed a string twice draws it twice.
 *
 * Removing the guard is not the fix — it exists because models genuinely do drop
 * the headline. The fix is telling the image model each string appears exactly
 * once, so a duplicated instruction is harmless rather than literal.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai", () => ({
  generateObjectWithFallback: (...a) => generateObjectWithFallback(...a),
}));
vi.mock("../buildArtDirectorPrompt", () => ({
  buildArtDirectorPrompt: () => "brief",
  registerForAdIndex: () => null,
}));

const { artDirectAd } = await import("../artDirectAd");

const withPrompt = (image_prompt) => {
  generateObjectWithFallback.mockResolvedValue({ object: { image_prompt } });
};

beforeEach(() => {
  generateObjectWithFallback.mockReset();
});

describe("the duplicate-text guard", () => {
  it("says where each string goes, without naming duplication", async () => {
    withPrompt("A laptop on a desk with the headline set in a bar across the top");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).toMatch(/in the one place the scene gives it/i);
  });

  it("still re-states a headline the model actually dropped", async () => {
    // The guard has to keep working — models really do drop the headline.
    withPrompt("A laptop on a desk, moody light, no text mentioned at all here");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).toContain('the headline "Launch in 60 seconds"');
  });

  it("does not re-state a headline the model already wrote", async () => {
    withPrompt('A laptop with the headline "Launch in 60 seconds" in a bar across the top');
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).not.toContain('Include the headline "Launch in 60 seconds"');
  });

  it("recognises a paraphrase instead of appending the headline a second time", async () => {
    // THE ROOT CAUSE of headlines printing twice. The model wrote "Launch in sixty
    // seconds" for "Launch in 60 seconds", the normalised substring match missed,
    // the guard appended the headline again, and an image model handed a string
    // twice drew it twice. The prompt was then patched to apologise for this ("each
    // string appears EXACTLY ONCE", 87 words) rather than fixing the match. Token
    // coverage catches the paraphrase, so the duplicate never enters the prompt.
    withPrompt("A desk scene where the words Launch in sixty seconds sit in a top bar");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).not.toContain('Include the headline "Launch in 60 seconds"');
  });

  it("still re-states a headline that is genuinely absent, not merely reworded", async () => {
    withPrompt("An overhead shot of a tidy workbench in cold morning light, nothing written");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).toContain('the headline "Launch in 60 seconds"');
  });

  it("keeps the once-only rule as a backstop for anything that still slips through", async () => {
    withPrompt("A desk scene, no text of any kind");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).toMatch(/in the one place the scene gives it/i);
  });
});

describe("one headline, one lockup", () => {
  it("keeps a wrapped headline as one block", async () => {
    // Observed: one sentence broken across three separate pill blocks stacked
    // down the frame, reading as three unrelated fragments.
    withPrompt("A split before/after scene");
    const out = await artDirectAd({ headline: "First campaign live in minutes", productImageUrls: [] });
    expect(out.prompt).toMatch(/wraps stays one block of type/i);
  });

  it("requires other writing in the frame to be real words", async () => {
    // Observed: notebooks and screens filled with squiggle-text.
    withPrompt("A notebook beside a laptop");
    const out = await artDirectAd({ headline: "Done in seconds", productImageUrls: [] });
    expect(out.prompt).toMatch(/writing in the frame is real words/i);
  });

  it("stays quiet when the ad carries no text at all", async () => {
    withPrompt("A silent product scene with no text");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).not.toMatch(/in the one place the scene gives it/i);
    expect(out.prompt).not.toMatch(/writing in the frame is real words/i);
  });
});

describe("what must never appear in the frame", () => {
  it("forbids third-party logos and brand marks", async () => {
    // A generated Blot ad came back with a COMPETITOR'S logo in its chat panel:
    // someone else's trademark in paid advertising, a Meta policy problem, and an
    // ad promoting a rival on the owner's budget. This is the ONE prohibition that
    // survived the prompt diet, because the cost of getting it wrong is legal
    // rather than aesthetic.
    withPrompt("A laptop showing a chat panel");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/every brand name and logo in the frame is this advertiser's own/i);
  });

  it("applies even when the ad carries no text of its own", async () => {
    // A logo can turn up in a wordless frame just as easily, so this rule is not
    // attached to the text guard.
    withPrompt("A silent product scene");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/every brand name and logo in the frame is this advertiser's own/i);
    expect(out.prompt).not.toMatch(/in the one place the scene gives it/i);
  });

  it("never appends a defocus order, which is what fought the craft floor", async () => {
    // A diffusion model cannot render a screenful of small type and produces
    // text-shaped nonsense ("Pecouribua non-ombes") instead. The old fix was to
    // throw any busy screen OUT OF FOCUS — which blurs the thing the ad is selling
    // AND contradicted the software craft floor in the same prompt. The real fix
    // (show LESS interface, closer) is now an INPUT to the brief, so the scene is
    // written that way instead of being argued with afterwards.
    withPrompt("A split before/after with a busy dashboard on the left");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).not.toMatch(/out of focus/i);
    expect(out.prompt).not.toMatch(/complexity should read as texture/i);
  });
});

describe("prompt weight", () => {
  it("keeps the fixed scaffolding well under the scene the art director wrote", async () => {
    // The prompt that produced the bad SaaS ads was ~400 words of constant rules
    // around ~210 words of actual scene — so roughly two thirds of what the image
    // model read was boilerplate, most of it negations. Both Google's and Fal's
    // guides say to describe the frame and keep constraints few and specific.
    // This is a budget, not a style note: every rule added here has to displace one.
    const scene = "A close overhead shot of a founder's desk in warm afternoon light";
    withPrompt(scene);
    const out = await artDirectAd({
      headline: "Hours back. Every week.",
      cta: "Start free",
      productImageUrls: [],
    });
    const words = (s) => s.trim().split(/\s+/).length;
    const scaffold = words(out.prompt) - words(scene);
    expect(scaffold).toBeLessThan(220);
  });
});
