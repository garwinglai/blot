import { describe, it, expect } from "vitest";
import { theirWords } from "../drawOwnerPicture";
import { withOwnerPicture } from "../ownerPicture";

const said = "for 2, i want a split screen so left sdie says Ai that runs your meta ads. Just chat with it. On the right side I want a collage of ad generatted creatives of a product.";

describe("a described picture", () => {
  it("keeps words for the image only when they are the owner's, case aside", () => {
    expect(theirWords("AI that runs your Meta ads. Just chat with it.", said)).toBe("AI that runs your Meta ads. Just chat with it.");
    expect(theirWords("Your AI media buyer", said)).toBe(null);
    expect(theirWords(null, said)).toBe(null);
    // Their typos fixed, their words kept.
    const typed = "Left side that says AI that your run your meta ads in a chatinput box.";
    expect(theirWords("AI that runs your Meta ads", typed)).toBe("AI that runs your Meta ads");
    expect(theirWords("Your AI media buyer, on call", typed)).toBe(null);
  });

  it("puts their words on the image and only the photograph to the image model", () => {
    const concept = { id: "o1", hook: "Chat with it like your media buyer", design: { picture: "x", photo: null, render: "designed" } };
    const drawn = { hook: "Ai that runs your meta ads. Just chat with it.", photo: "A collage of many different ad photos of one product.", render: "designed" };
    const out = withOwnerPicture(concept, said, drawn);
    expect(out.hook).toBe(drawn.hook);
    expect(out.design).toMatchObject({ picture: said, photo: drawn.photo, owner_described: true });
    // Unread, their words are the picture and the photo, and the concept keeps its line.
    const picked = withOwnerPicture(concept, said, { ...drawn, picks: "The product is a pair of white sneakers." });
    expect(picked.design.picture).toBe(`${said}\nBlot's pick: The product is a pair of white sneakers.`);
    expect(withOwnerPicture(concept, said)).toMatchObject({ hook: concept.hook, design: { photo: said } });
  });
});
