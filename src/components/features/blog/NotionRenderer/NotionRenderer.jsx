"use client";

import NotionBlock from "./NotionBlock";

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
 * Main Notion content renderer
 * Handles list grouping and delegates block rendering
 */
export function NotionRenderer({ blocks }) {
  const groupedBlocks = groupListItems(blocks);

  return (
    <div className="text-ink max-w-none">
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
