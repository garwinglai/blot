"use client";

import RichText from "../RichText";

export default function Toggle({ content }) {
  return (
    <details className="my-4">
      <summary className="font-medium hover:opacity-80">
        <RichText richText={content.rich_text} />
      </summary>
    </details>
  );
}
