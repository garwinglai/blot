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
  it("says each string appears exactly once", async () => {
    withPrompt("A laptop on a desk with the headline set in a bar across the top");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).toMatch(/EXACTLY ONCE/);
    expect(out.prompt).toMatch(/never repeat, echo, duplicate or shadow/i);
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

  it("carries the once-only rule even when the guard DID duplicate the string", async () => {
    // The exact failing shape: the model paraphrased, so `mentions` misses, the
    // guard appends, and the words now appear twice in the prompt. The rule is
    // what stops that becoming two lines of type in the picture.
    withPrompt("A desk scene where the words Launch in sixty seconds sit in a top bar");
    const out = await artDirectAd({ headline: "Launch in 60 seconds", productImageUrls: [] });
    expect(out.prompt).toContain('the headline "Launch in 60 seconds"');
    expect(out.prompt).toMatch(/EXACTLY ONCE/);
  });
});

describe("one headline, one lockup", () => {
  it("forbids splitting a line into scattered labels", async () => {
    // Observed: one sentence broken across three separate pill blocks stacked
    // down the frame, reading as three unrelated fragments.
    withPrompt("A split before/after scene");
    const out = await artDirectAd({ headline: "First campaign live in minutes", productImageUrls: [] });
    expect(out.prompt).toMatch(/ONE lockup/);
    expect(out.prompt).toMatch(/never split into separate scattered labels/i);
  });

  it("forbids gibberish standing in for real writing", async () => {
    // Observed: notebooks and screens filled with squiggle-text.
    withPrompt("A notebook beside a laptop");
    const out = await artDirectAd({ headline: "Done in seconds", productImageUrls: [] });
    expect(out.prompt).toMatch(/never squiggles or gibberish/i);
  });

  it("stays quiet when the ad carries no text at all", async () => {
    withPrompt("A silent product scene with no text");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).not.toMatch(/EXACTLY ONCE/);
  });
});

describe("what must never appear in the frame", () => {
  it("forbids third-party logos and brand marks", async () => {
    // A generated Blot ad came back with a COMPETITOR'S logo in its chat panel:
    // someone else's trademark in paid advertising, a Meta policy problem, and an
    // ad promoting a rival on the owner's budget.
    withPrompt("A laptop showing a chat panel");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/no competitor marks/i);
    expect(out.prompt).toMatch(/belonging to any company other than this advertiser/i);
  });

  it("applies even when the ad carries no text of its own", async () => {
    // A logo can turn up in a wordless frame just as easily, so this rule is not
    // attached to the text guard.
    withPrompt("A silent product scene");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/no competitor marks/i);
    expect(out.prompt).not.toMatch(/EXACTLY ONCE/);
  });

  it("tells busy screens to go out of focus instead of faking legibility", async () => {
    // Asking a diffusion model to render a dense dashboard legibly cannot work —
    // it produces text-shaped nonsense ("Pecouribua non-ombes") that reads worse
    // than blur because it invites reading.
    withPrompt("A split before/after with a busy dashboard on the left");
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/SOFTLY OUT OF FOCUS/);
    expect(out.prompt).toMatch(/complexity should read as texture/i);
    expect(out.prompt).toMatch(/exactly ONE element sharp/i);
  });
});
