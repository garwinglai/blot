"use client";

export function NotionRenderer({ blocks }) {
  // Group consecutive list items together
  const groupedBlocks = groupListItems(blocks);

  return (
    <div className="prose prose-lg max-w-none">
      {groupedBlocks.map((block, index) => {
        if (block.type === "bulleted_list") {
          return (
            <ul key={index} className="list-disc pl-6 my-4">
              {block.items.map((item) => (
                <NotionBlock key={item.id} block={item} />
              ))}
            </ul>
          );
        }
        if (block.type === "numbered_list") {
          return (
            <ol key={index} className="list-decimal pl-6 my-4">
              {block.items.map((item) => (
                <NotionBlock key={item.id} block={item} />
              ))}
            </ol>
          );
        }
        return <NotionBlock key={block.id} block={block} />;
      })}
    </div>
  );
}

/**
 * Group consecutive list items into list containers
 */
function groupListItems(blocks) {
  const grouped = [];
  let currentList = null;

  for (const block of blocks) {
    if (block.type === "bulleted_list_item") {
      if (currentList?.type === "bulleted_list") {
        currentList.items.push(block);
      } else {
        if (currentList) grouped.push(currentList);
        currentList = { type: "bulleted_list", items: [block] };
      }
    } else if (block.type === "numbered_list_item") {
      if (currentList?.type === "numbered_list") {
        currentList.items.push(block);
      } else {
        if (currentList) grouped.push(currentList);
        currentList = { type: "numbered_list", items: [block] };
      }
    } else {
      if (currentList) {
        grouped.push(currentList);
        currentList = null;
      }
      grouped.push(block);
    }
  }

  if (currentList) grouped.push(currentList);
  return grouped;
}

/**
 * Render rich text with formatting
 */
function RichText({ richText }) {
  if (!richText?.length) return null;

  return richText.map((text, i) => {
    const { annotations, href } = text;
    let content = text.plain_text;

    // Build class names based on annotations
    const classNames = [];
    if (annotations.code) {
      classNames.push("bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono");
    }

    // Wrap content with formatting elements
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
    if (annotations.code) {
      element = (
        <code key={i} className="bg-gray-100 px-1.5 py-0.5 rounded text-sm">
          {content}
        </code>
      );
    }
    if (href) {
      element = (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline"
        >
          {element}
        </a>
      );
    }

    return element;
  });
}

/**
 * Render a single Notion block
 */
function NotionBlock({ block }) {
  const { type } = block;
  const content = block[type];

  switch (type) {
    case "paragraph":
      if (!content.rich_text?.length) {
        return <div className="h-4" />; // Empty paragraph as spacing
      }
      return (
        <p className="my-4 leading-relaxed">
          <RichText richText={content.rich_text} />
        </p>
      );

    case "heading_1":
      return (
        <h1 className="text-3xl font-bold mt-8 mb-4">
          <RichText richText={content.rich_text} />
        </h1>
      );

    case "heading_2":
      return (
        <h2 className="text-2xl font-bold mt-6 mb-3">
          <RichText richText={content.rich_text} />
        </h2>
      );

    case "heading_3":
      return (
        <h3 className="text-xl font-semibold mt-5 mb-2">
          <RichText richText={content.rich_text} />
        </h3>
      );

    case "bulleted_list_item":
    case "numbered_list_item":
      return (
        <li className="my-1">
          <RichText richText={content.rich_text} />
        </li>
      );

    case "to_do":
      return (
        <div className="flex items-start gap-2 my-2">
          <input
            type="checkbox"
            checked={content.checked}
            readOnly
            className="mt-1.5"
          />
          <span className={content.checked ? "line-through text-gray-500" : ""}>
            <RichText richText={content.rich_text} />
          </span>
        </div>
      );

    case "toggle":
      return (
        <details className="my-4">
          <summary className="cursor-pointer font-medium">
            <RichText richText={content.rich_text} />
          </summary>
        </details>
      );

    case "image":
      const imageSrc = content.file?.url || content.external?.url;
      const imageCaption = content.caption?.[0]?.plain_text || "";
      return (
        <figure className="my-6">
          <img
            src={imageSrc}
            alt={imageCaption}
            className="w-full rounded-lg"
          />
          {imageCaption && (
            <figcaption className="text-center text-sm text-gray-500 mt-2">
              {imageCaption}
            </figcaption>
          )}
        </figure>
      );

    case "video":
      const videoUrl = content.file?.url || content.external?.url;
      return (
        <video src={videoUrl} controls className="w-full rounded-lg my-6" />
      );

    case "code":
      const language = content.language || "plaintext";
      return (
        <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-x-auto my-6">
          <code className="text-sm">
            {content.rich_text.map((t) => t.plain_text).join("")}
          </code>
        </pre>
      );

    case "quote":
      return (
        <blockquote className="border-l-4 border-gray-300 pl-4 italic my-6 text-gray-700">
          <RichText richText={content.rich_text} />
        </blockquote>
      );

    case "callout":
      return (
        <div className="flex gap-3 p-4 bg-gray-100 rounded-lg my-6">
          <span className="text-xl">{content.icon?.emoji}</span>
          <div>
            <RichText richText={content.rich_text} />
          </div>
        </div>
      );

    case "divider":
      return <hr className="my-8 border-gray-200" />;

    case "bookmark":
      return (
        <a
          href={content.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block p-4 border border-gray-200 rounded-lg hover:bg-gray-50 my-4 text-blue-600 hover:underline"
        >
          {content.url}
        </a>
      );

    case "embed":
      return (
        <iframe
          src={content.url}
          className="w-full h-96 rounded-lg my-6 border-0"
          title="Embedded content"
        />
      );

    case "table":
      // Tables require fetching child blocks - simplified version
      return (
        <div className="my-6 overflow-x-auto">
          <p className="text-gray-500 italic">[Table content]</p>
        </div>
      );

    case "column_list":
    case "column":
      // Columns require recursive rendering - simplified
      return null;

    default:
      // Log unsupported blocks in development
      if (process.env.NODE_ENV === "development") {
        console.log("Unsupported block type:", type);
      }
      return null;
  }
}
