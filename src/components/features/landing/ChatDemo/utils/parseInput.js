/**
 * Parse user input to find active @ or / triggers
 * @param {string} text - The user input text
 * @returns {Object} - Parse result with trigger info or { active: false }
 */
export function parseUserInput(text) {
  // Find the last @ or / that's not already completed
  const atIndex = text.lastIndexOf("@");
  const slashIndex = text.lastIndexOf("/");

  // Determine which trigger is active (the later one in the string)
  let triggerIndex = -1;
  let triggerType = null;
  let triggerChar = "";

  if (atIndex > slashIndex) {
    triggerIndex = atIndex;
    triggerType = "asset";
    triggerChar = "@";
  } else if (slashIndex > atIndex) {
    triggerIndex = slashIndex;
    triggerType = "integration";
    triggerChar = "/";
  }

  if (triggerIndex === -1) {
    return { active: false };
  }

  // Get the text after the trigger (the filter)
  const afterTrigger = text.substring(triggerIndex + 1);

  // If there's a space after the trigger text, the autocomplete is done
  if (afterTrigger.includes(" ")) {
    return { active: false };
  }

  return {
    active: true,
    triggerType,
    triggerChar,
    triggerIndex,
    filterText: afterTrigger,
  };
}

/**
 * Render user input text with colored @ and / references
 * @ references are purple (text-grape)
 * / references use shimmer effect (nav-glow-text)
 * @param {string} userInput - The user input text
 * @param {number} activeTriggerIndex - Index of the active trigger (-1 if none)
 * @returns {React.ReactNode[]} - Array of styled span elements
 */
export function parseUserInputForDisplay(userInput, activeTriggerIndex = -1) {
  if (!userInput) return [];

  const parts = [];
  let i = 0;
  let partIndex = 0;

  while (i < userInput.length) {
    const char = userInput[i];

    if (char === "@" || char === "/") {
      // Find the end of this reference (next space or end of string)
      let endIndex = i + 1;
      while (endIndex < userInput.length && userInput[endIndex] !== " ") {
        endIndex++;
      }

      // Check if this is the active trigger (for positioning the popup)
      const isActiveTrigger = i === activeTriggerIndex;
      // Determine if this is an integration (/) or asset (@)
      const isIntegration = char === "/";

      parts.push({
        key: partIndex++,
        text: userInput.substring(i, endIndex),
        type: "reference",
        isActiveTrigger,
        isIntegration,
      });
      i = endIndex;
    } else {
      // Find the next @ or / or end of string
      let endIndex = i + 1;
      while (
        endIndex < userInput.length &&
        userInput[endIndex] !== "@" &&
        userInput[endIndex] !== "/"
      ) {
        endIndex++;
      }

      parts.push({
        key: partIndex++,
        text: userInput.substring(i, endIndex),
        type: "text",
        isActiveTrigger: false,
        isIntegration: false,
      });
      i = endIndex;
    }
  }

  return parts;
}
