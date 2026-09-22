import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import UserMessageImages from "../UserMessageImages";
import { annotateMessageWithImages } from "@/lib/ai/shared/imageAnnotations";

const src = (p) => readFileSync(join(process.cwd(), p), "utf8");
const render = (props) => renderToStaticMarkup(createElement(UserMessageImages, props));

/**
 * An attached image is shown on the message that carried it. The composer row
 * stages one turn and clears on send, so this bubble is the durable record —
 * and the numbering it shows is the same numbering the model was handed.
 *
 * ⚠️ No jsdom in this project, so these render with react-dom/server and assert
 * on markup.
 */
describe("UserMessageImages", () => {
  it("renders nothing without images", () => {
    expect(render({ imageUrls: [] })).toBe("");
    expect(render({})).toBe("");
    expect(render({ imageUrls: null })).toBe("");
  });

  it("renders a thumbnail per attached image, in array order", () => {
    const html = render({ imageUrls: ["https://x/a.png", "https://x/b.png"] });
    expect(html.indexOf("https://x/a.png")).toBeLessThan(html.indexOf("https://x/b.png"));
    expect(html.match(/<img/g)).toHaveLength(2);
  });

  /**
   * ⚠️ THE CONTRACT. annotateMessageWithImages tells Blot "image 1", "image 2"
   * against the same array. If the badges and the annotation ever disagree,
   * "make image 2 warmer" edits the wrong picture.
   */
  it("numbers the badges to match what the model is told", () => {
    const urls = ["https://x/a.png", "https://x/b.png", "https://x/c.png"];
    const html = render({ imageUrls: urls });
    const annotation = annotateMessageWithImages("hi", urls);

    urls.forEach((url, i) => {
      expect(annotation).toContain(`image ${i + 1}: ${url}`);
    });
    // Badge order in the markup follows the same array.
    const badges = [...html.matchAll(/rounded-tr-md[^>]*>(\d+)</g)].map((m) => m[1]);
    expect(badges).toEqual(["1", "2", "3"]);
  });

  it("leaves a lone image unnumbered, since there is nothing to tell apart", () => {
    const html = render({ imageUrls: ["https://x/only.png"] });
    expect(html).not.toContain("rounded-tr-md");
  });

  it("shows a video as a video, not a broken image", () => {
    const html = render({ imageUrls: ["https://x/clip.mp4"] });
    expect(html).toContain("<video");
    expect(html).not.toContain("<img");
  });

  /** The control is the picture, so the picture's button is what gets named. */
  it("names every picture for a screen reader", () => {
    const html = render({ imageUrls: ["https://x/a.png", "https://x/b.png"] });
    expect(html).toContain('aria-label="Enlarge attached image 1"');
    expect(html).toContain('aria-label="Enlarge attached image 2"');
    // A lone picture needs no number to be told apart.
    expect(render({ imageUrls: ["https://x/only.png"] })).toContain(
      'aria-label="Enlarge the attached image"',
    );
  });

  /**
   * Click to open, click to close. The height is what grows — a transform would
   * leave the frame and the glyph at their final size from the first frame.
   */
  it("offers an enlarge toggle on every picture", () => {
    const html = render({ imageUrls: ["https://x/a.png"] });
    expect(html).toContain("cursor-zoom-in");
    expect(html).toContain("<button");

    const src = readFileSync(
      join(process.cwd(), "src/components/features/chat/ChatMessage/UserMessageImage.jsx"),
      "utf8",
    );
    expect(src).toContain("maxHeight: open ? OPEN_PX : SHUT_PX");
    expect(src).toContain("cursor-zoom-out");
    // Reduced motion gets the end state, not the animation.
    expect(src).toContain("useReducedMotion");
    expect(src).toContain("duration: reduceMotion ? 0 : 0.24");
  });

  /** Big enough to recognise the ad without opening it. */
  it("shows the picture at a size worth looking at, in its own shape", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/features/chat/ChatMessage/UserMessageImage.jsx"),
      "utf8",
    );
    expect(src).toContain("const SHUT_PX = 192;");
    expect(src).toContain("const OPEN_PX = 384;");
    // Height set, width from the image — never cropped to a square.
    expect(src).toContain("h-auto w-auto max-w-full");
    expect(src).not.toContain("object-cover");
  });
});

/**
 * ⚠️ A PICTURE IS THE SAME SIZE WHOEVER PUT IT THERE. Blot shows the owner's own ads
 * back to them with `![thumb:…]` when it asks what to do with one — run it as it is,
 * rebuild it, or take the idea. That rendered as a 48px `object-cover` square until
 * 2026-09-21: a favicon of the exact thing the owner was being asked to decide about, too
 * small to tell two of their ads apart, cropped so a story and a square looked the same,
 * and with no way to open it.
 */
describe("Blot's thumbnails are the same picture component as the owner's own", () => {
  const message = src("src/components/features/chat/ChatMessage/ChatMessage.jsx");

  it("renders a thumb through the shared component, not a bespoke crop", () => {
    expect(message).toContain("<UserMessageImage url={src} label={alt.slice(6)");
    // The favicon that was there before: a fixed square that crops the picture.
    expect(message).not.toContain("w-12 h-12 rounded-md object-cover");
  });

  // One component is the whole point: one size, one animation, and a change in either
  // place lands in both rather than drifting apart.
  it("gets its size and its open toggle from that one component", () => {
    const image = src("src/components/features/chat/ChatMessage/UserMessageImage.jsx");
    expect(image).toContain("const SHUT_PX = 192;");
    expect(image).toContain("maxHeight: open ? OPEN_PX : SHUT_PX");
    expect(message).toContain('import UserMessageImage from "./UserMessageImage"');
  });
});

describe("the sent message is where attachments live", () => {
  const message = src("src/components/features/chat/ChatMessage/ChatMessage.jsx");
  const input = src("src/components/features/chat/ChatInput/hooks/useChatInput.js");

  it("renders the user bubble's own image_urls", () => {
    expect(message).toContain("<UserMessageImages imageUrls={message.metadata?.image_urls || []} />");
  });

  /**
   * ⚠️ OUTSIDE THE BUBBLE. The bubble is speech; an attached picture is not, and
   * boxing it in the same card capped it at the bubble's padding. The column
   * stacks it above instead — if this ever goes back inside the bg-card div, the
   * picture is a bullet point in a sentence again.
   */
  it("stacks the pictures above the bubble, not inside it", () => {
    const branch = message.slice(message.indexOf("if (isUser) {"), message.indexOf("const hasPlanDocument"));
    expect(branch).toContain('className="py-2 flex flex-col items-end gap-1.5"');
    expect(branch.indexOf("<UserMessageImages")).toBeLessThan(branch.indexOf("bg-card text-ink"));
  });

  /** The row stages one turn. Every send empties it — no working set survives. */
  it("clears the composer row on send", () => {
    expect(input).toContain("setDraftImages([])");
    expect(input).toContain("setActiveImageIds(new Set());");
    expect(input).toContain("setMultiSelectOrder([]);");
    // The old carry-over baton is gone with it.
    expect(input).not.toContain("pendingWorkingSetCarryover");
  });

  /**
   * ⚠️ THE PICTURES ARE THERE FROM THE FIRST FRAME, INCLUDING ON A NEW CHAT.
   * The first message of a new conversation is rendered from `pendingMessage`
   * while createConversation is still in flight, and only then replaced by
   * useChat's optimistic message. Built from the text alone, that bubble sat
   * imageless for a whole round trip and read as a freeze on the thing the
   * owner had just attached. Both builders derive urls through imageUrlsOf, so
   * the swap is invisible.
   */
  it("shows the pictures while the conversation is still being created", () => {
    const orch = src("src/components/features/platform/PersistentChatPanel/useChatOrchestration.js");
    expect(orch).toContain("setPendingMessage({ content, imageUrls: imageUrlsOf(imageUrls) });");
    expect(orch).toContain("image_urls: pendingMessage.imageUrls");
    expect(orch).toContain("content: pendingMessage.content,");
    // The optimistic message that replaces it derives its urls the same way.
    expect(src("src/hooks/chat/useChat.js")).toContain("imageUrlsOf(images)");
  });

  /**
   * ⚠️ A BILLING BLOCK UN-SENDS THE MESSAGE. useChat rolls the optimistic bubble
   * back, so the attachments have no home left — the restore baton has to carry
   * the row, not just the words, or the owner tops up and resends a prompt whose
   * "#token"s point at nothing.
   */
  it("gives the images back when a send bounces for credits", () => {
    expect(input).toContain("pendingCreditRestore = { text: messageContent, images: draftImages };");
    expect(input).toContain("setDraftImages(images || []);");
  });
});
