"use client";

import RichText from "../RichText";

export default function Callout({ content }) {
  return (
    <div className="flex gap-3 p-4 bg-silver/30 rounded-lg my-6">
      <span className="text-xl">{content.icon?.emoji}</span>
      <div>
        <RichText richText={content.rich_text} />
      </div>
    </div>
  );
}
