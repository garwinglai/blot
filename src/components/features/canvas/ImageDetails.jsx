"use client";

import { PromptDetail } from "@/components/ui";
import EditableName from "./EditableName";

// Image format from the URL (or a data: URL's mime) — JPG, PNG, WEBP, etc.
// Falls back to "—" when the url carries no recognizable extension.
function fileType(url) {
  if (!url) return "—";
  const norm = (ext) => {
    const map = { jpg: "JPG", jpeg: "JPG", png: "PNG", webp: "WEBP", gif: "GIF", svg: "SVG", avif: "AVIF" };
    return map[ext.toLowerCase()] || "—";
  };
  if (url.startsWith("data:")) {
    const m = url.match(/^data:image\/([a-z0-9.+-]+)/i);
    return m ? norm(m[1]) : "—";
  }
  const path = url.split(/[?#]/)[0];
  const ext = path.slice(path.lastIndexOf(".") + 1);
  return ext.length <= 5 ? norm(ext) : "—";
}

function aspectLabel(w, h) {
  if (!w || !h) return "—";
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const d = gcd(w, h);
  const rw = w / d;
  const rh = h / d;
  // Clean ratios (1:1, 4:5, 16:9) show reduced; messy ones fall back to a decimal.
  if (rw <= 20 && rh <= 20) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[12px]">
      <span className="shrink-0 text-slate/60">{label}</span>
      {children}
    </div>
  );
}

function Value({ children, title }) {
  return (
    <span className="max-w-[140px] truncate text-right font-medium text-ink" title={title}>
      {children}
    </span>
  );
}

/**
 * Read-only details for the Canvas studio's active image — name (editable),
 * resolution, aspect, and, for AI images, the source/model/prompt and a
 * clickable base image that navigates back to what it was generated from.
 *
 * Takes the right panel's leftover height and scrolls INSIDE that. It is the
 * only scrollable thing in the column on purpose: the AI edit box, Apply, and
 * the reference image have to stay reachable no matter how long the prompt on
 * the active image is.
 *
 * `assetPrompt` covers the case the in-session prompt can't: an image opened
 * from the library was generated in some earlier session, so its prompt lives on
 * the asset row, not on this canvas entry. The parent passes it only when the
 * active image IS that asset.
 */
export default function ImageDetails({ image, onSelectBase, onRename, assetPrompt = null }) {
  const generated = image.source === "generated";
  const res = image.width && image.height ? `${image.width} × ${image.height}` : "—";

  // In-session generation wins; otherwise fall back to what the library recorded.
  const promptText = image.prompt || assetPrompt || null;

  return (
    // min-h keeps a couple of rows visible even in a cramped panel rather than
    // collapsing to nothing; past that the column's own scroll takes over.
    <div className="flex-1 min-h-[7rem] overflow-y-auto space-y-1.5 border-t border-slate/15 pt-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate/60">Image details</p>

      <Row label="Name">
        <EditableName value={image.label || "Image"} onCommit={(name) => onRename?.(image.id, name)} />
      </Row>
      <Row label="Resolution">
        <Value title={res}>{res}</Value>
      </Row>
      <Row label="Aspect">
        <Value>{aspectLabel(image.width, image.height)}</Value>
      </Row>
      <Row label="File type">
        <Value>{fileType(image.url)}</Value>
      </Row>
      <Row label="Source">
        <Value>{image.source === "edited" ? "Edited" : generated ? "AI generated" : "Imported"}</Value>
      </Row>

      {generated && image.model && (
        <Row label="AI model">
          <Value title={image.model}>{image.model}</Value>
        </Row>
      )}
      {generated && image.base?.url && (
        <Row label="Base image">
          <button
            type="button"
            onClick={() => onSelectBase?.(image.base)}
            className="max-w-[140px] truncate text-right font-medium text-plum hover:underline"
            title={`Go to ${image.base.label || "base image"}`}
          >
            {image.base.label || "Image"}
          </button>
        </Row>
      )}
      <PromptDetail prompt={promptText} className="pt-1" />
    </div>
  );
}
