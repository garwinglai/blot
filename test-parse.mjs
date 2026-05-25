import { parseContent } from "./src/components/features/chat/ChatMessage/parseContent.js";

const content = "Compare @The Draft Snowboard and @The Hidden Snowboard";
const products = [
  { id: "1", title: "The Draft Snowboard" },
  { id: "2", title: "The Hidden Snowboard" },
  { id: "3", title: "The Minimal Snowboard" },
];

const result = parseContent(content, { products });
console.log(JSON.stringify(result, null, 2));
