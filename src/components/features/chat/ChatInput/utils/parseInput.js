/**
 * Parse input to detect @, #, / mention triggers
 * @ → product reference, # → asset/image reference, / → integration
 */

const TRIGGERS = {
  '@': 'product',
  '#': 'asset',
  '/': 'integration',
};

/**
 * Parse input to detect active mention trigger
 * @param {string} text - Current input text
 * @param {number} cursorPosition - Cursor position
 * @returns {{ active: boolean, type: string|null, triggerIndex: number, query: string }}
 */
export function parseInput(text, cursorPosition) {
  if (!text || cursorPosition === 0) {
    return { active: false, type: null, triggerIndex: -1, query: '' };
  }

  // Look backwards from cursor for trigger character
  const beforeCursor = text.slice(0, cursorPosition);

  // Find the last trigger that isn't followed by a space (completed mention)
  for (const [char, type] of Object.entries(TRIGGERS)) {
    const lastIndex = beforeCursor.lastIndexOf(char);
    if (lastIndex === -1) continue;

    const afterTrigger = beforeCursor.slice(lastIndex + 1);

    // Check if there's a space (mention was completed)
    if (afterTrigger.includes(' ')) continue;

    // Check if trigger is at start or after whitespace (not mid-word)
    if (lastIndex > 0 && !/\s/.test(beforeCursor[lastIndex - 1])) continue;

    return {
      active: true,
      type,
      triggerIndex: lastIndex,
      query: afterTrigger.toLowerCase(),
    };
  }

  return { active: false, type: null, triggerIndex: -1, query: '' };
}
