import { generateTextWithFallback } from "../../../core";

export async function generateTitle(firstMessage) {
  const { text } = await generateTextWithFallback("fast", {
    system: "Generate a short, descriptive title (3-6 words) for a conversation that starts with this message. Just return the title, nothing else.",
    prompt: firstMessage,
    maxTokens: 64,
  });
  return text.trim();
}
