// The scripted turn the hero composer plays on loop: type, pull up the @
// product menu, type, pull up the # image menu, send. Same triggers and same
// menus the real chat input uses, so the demo is the product, not a mock-up.

// Dropdown rows render at 28px, so these point at 96px thumbs rather than the
// full-size ads in the strip above.
const PRODUCTS = [
  { id: "p1", label: "Ellie Pad", sub: "Product", url: "/landing/hero/thumbs/demo-pad-box.webp" },
  { id: "p2", label: "Nomo Bed", sub: "Product" },
  { id: "p3", label: "Memory Jar", sub: "Product" },
];

const ASSETS = [
  { id: "a1", label: "ellie-pad-studio.png", sub: "Image", url: "/landing/hero/thumbs/demo-pad-studio.webp" },
  { id: "a2", label: "ellie-pad-lifestyle.png", sub: "Image", url: "/landing/hero/thumbs/demo-pad-lifestyle.webp" },
  { id: "a3", label: "hook-test-v2.png", sub: "Image", url: "/landing/hero/thumbs/demo-pad-box.webp" },
];

const SCRIPT = [
  { kind: "type", text: "Make 3 ads for " },
  { kind: "menu", trigger: "product", options: PRODUCTS, pick: 0 },
  { kind: "type", text: " using " },
  { kind: "menu", trigger: "asset", options: ASSETS, pick: 1 },
  { kind: "send" },
];

const TYPE_MS = 55;
const MENU_OPEN_MS = 650;
const MENU_STEP_MS = 420;
const AFTER_PICK_MS = 400;
const SEND_MS = 1100;
const RESET_MS = 900;

// Precomputing every frame keeps playback to one timer and one state value:
// no interleaved typing/menu/selection effects racing each other.
export function buildFrames() {
  const frames = [];
  let tokens = [];
  const push = (partial, menu, ms, sending) =>
    frames.push({ tokens, partial, menu, ms, sending: !!sending });

  for (const step of SCRIPT) {
    if (step.kind === "type") {
      for (let i = 1; i <= step.text.length; i++) push(step.text.slice(0, i), null, TYPE_MS);
      tokens = [...tokens, { kind: "text", value: step.text }];
      continue;
    }

    if (step.kind === "menu") {
      const char = step.trigger === "product" ? "@" : "#";
      const menuAt = (highlighted) => ({
        trigger: step.trigger,
        options: step.options,
        highlighted,
      });
      push(char, menuAt(0), MENU_OPEN_MS);
      for (let i = 1; i <= step.pick; i++) push(char, menuAt(i), MENU_STEP_MS);
      const picked = step.options[step.pick];
      tokens = [...tokens, { kind: "chip", trigger: step.trigger, label: picked.label }];
      push("", null, AFTER_PICK_MS);
      continue;
    }

    push("", null, SEND_MS, true);
    tokens = [];
    push("", null, RESET_MS);
  }

  return frames;
}
