"use client";

import RichText from "../RichText";

export default function Toggle({ content }) {
  return (
    <details className="my-4">
      <summary className="cursor-pointer font-medium">
        <RichText richText={content.rich_text} />
      </summary>
    </details>
  );
}
