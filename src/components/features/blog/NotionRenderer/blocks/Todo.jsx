"use client";

import RichText from "../RichText";

export default function Todo({ content }) {
  return (
    <div className="flex items-start gap-2 my-2">
      <input
        type="checkbox"
        checked={content.checked}
        readOnly
        className="mt-1.5"
      />
      <span className={content.checked ? "line-through text-slate" : ""}>
        <RichText richText={content.rich_text} />
      </span>
    </div>
  );
}
