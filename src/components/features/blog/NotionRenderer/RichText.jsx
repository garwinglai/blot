"use client";

/**
 * Render rich text with Notion formatting (bold, italic, code, links, etc.)
 */
export default function RichText({ richText }) {
  if (!richText?.length) return null;

  return richText.map((text, i) => {
    const { annotations, href } = text;
    const content = text.plain_text;

    // Handle code annotation with design token colors
    if (annotations.code) {
      return (
        <code key={i} className="bg-silver/30 px-1.5 py-0.5 rounded text-sm">
          {content}
        </code>
      );
    }

    // Build element with formatting
    let element = <span key={i}>{content}</span>;

    if (annotations.bold) {
      element = <strong key={i}>{element}</strong>;
    }
    if (annotations.italic) {
      element = <em key={i}>{element}</em>;
    }
    if (annotations.strikethrough) {
      element = <s key={i}>{element}</s>;
    }
    if (annotations.underline) {
      element = <u key={i}>{element}</u>;
    }
    if (href) {
      element = (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-plum hover:underline"
        >
          {element}
        </a>
      );
    }

    return element;
  });
}
