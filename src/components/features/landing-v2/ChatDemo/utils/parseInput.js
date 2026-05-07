// Map trigger char → type
const TRIGGER_TYPE = { "@": "product", "#": "asset", "/": "integration" };

export function parseUserInput(text) {
  const triggers = ["@", "#", "/"];

  let triggerIndex = -1;
  let triggerChar = "";
  for (const ch of triggers) {
    const idx = text.lastIndexOf(ch);
    if (idx > triggerIndex) {
      triggerIndex = idx;
      triggerChar = ch;
    }
  }

  if (triggerIndex === -1) return { active: false };

  const afterTrigger = text.substring(triggerIndex + 1);
  if (afterTrigger.includes(" ")) return { active: false };

  return {
    active: true,
    triggerType: TRIGGER_TYPE[triggerChar],
    triggerChar,
    triggerIndex,
    filterText: afterTrigger,
  };
}

export function parseUserInputForDisplay(userInput, activeTriggerIndex = -1) {
  if (!userInput) return [];

  const parts = [];
  let i = 0;
  let partIndex = 0;
  const isTrigger = (c) => c === "@" || c === "#" || c === "/";

  while (i < userInput.length) {
    const char = userInput[i];

    if (isTrigger(char)) {
      let endIndex = i + 1;
      while (endIndex < userInput.length && userInput[endIndex] !== " ") {
        endIndex++;
      }

      parts.push({
        key: partIndex++,
        text: userInput.substring(i, endIndex),
        type: "reference",
        isActiveTrigger: i === activeTriggerIndex,
        triggerType: TRIGGER_TYPE[char],
      });
      i = endIndex;
    } else {
      let endIndex = i + 1;
      while (endIndex < userInput.length && !isTrigger(userInput[endIndex])) {
        endIndex++;
      }

      parts.push({
        key: partIndex++,
        text: userInput.substring(i, endIndex),
        type: "text",
        isActiveTrigger: false,
        triggerType: null,
      });
      i = endIndex;
    }
  }

  return parts;
}
