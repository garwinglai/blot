import { CHAT_GROUND, CHAT_BUBBLE, CHAT_INK } from "./tokens";

// Column 2 of the share card: one real turn of Blot's chat, in the app's
// default dark theme. The shapes are the product's — user right in a bubble
// with the bottom-right corner squared off so the tail points at the speaker,
// Blot left as bare prose with no bubble. See ChatMessage.jsx.
//
// ⚠️ TWO LINES TOTAL, AND THAT IS THE DESIGN. Most of this card is read as a
// thumbnail in a scrolling feed, where a paragraph is a grey smear and only a
// sentence survives. Every word cut here buys type size, which is the only
// thing that decides whether the exchange is legible at 300px wide. An earlier
// draft carried the spend figures and a budget recommendation; it was better
// prose and a worse card. If you add a line, take one out.
const ASK = "Create a Meta campaign for me";
const REPLY = "Sure. Let me first analyze your business.";

// ⚠️ NO MODE LABEL ABOVE THE REPLY. The real "Analyzing" chip would sit
// directly on top of the word "analyze" and say it twice, and at feed scale it
// is unreadable texture. Blot renders no label in converse mode either, so
// leaving it out is also the more faithful screenshot.
export function ChatPreview() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 30,
        // ⚠️ AN EXPLICIT WIDTH, NOT flexGrow. satori does not shrink a flex
        // child to its container the way a browser does: on flexGrow the panel
        // grew past the card's right padding and every line ran off the edge.
        // 1200 canvas - 128 padding - 400 left column - 56 gap.
        width: 616,
        height: 320,
        backgroundColor: CHAT_GROUND,
        borderRadius: 28,
        padding: 40,
      }}
    >
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <div
          style={{
            display: "flex",
            padding: "16px 24px",
            backgroundColor: CHAT_BUBBLE,
            color: CHAT_INK,
            fontSize: 32,
            lineHeight: 1.3,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            borderBottomRightRadius: 0,
            borderBottomLeftRadius: 16,
          }}
        >
          {ASK}
        </div>
      </div>
      {/* ⚠️ NARROWER THAN THE PANEL ON PURPOSE. At the full width this breaks
          as "...analyze your / business.", leaving one word alone on the second
          line. 380 moves the break to "Sure. Let me first / analyze your
          business.", which is two halves of roughly equal length. */}
      <div style={{ display: "flex", width: 380, color: CHAT_INK, fontSize: 32, lineHeight: 1.4 }}>
        {REPLY}
      </div>
    </div>
  );
}
