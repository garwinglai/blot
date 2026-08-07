"use client";

import { ChoiceList, ChoiceRow } from "@/components/features/chat/ChoiceList";
import { buildRedrawOptions } from "./redrawOptions";

/**
 * What should happen to an ad when Blot redraws its picture.
 *
 * Clicking Regenerate is not a brief. This card is what stands between that
 * click and the user's credits: they pick keep / new / none / your call instead
 * of finding out afterwards. The rows and the rule about which ones exist live
 * in redrawOptions.js.
 */
export default function RedrawOptionsChoice({ currentWords = null, onSelect, disabled }) {
  return (
    <ChoiceList label="Choose how to redraw this ad">
      {buildRedrawOptions(currentWords).map((opt) => (
        <ChoiceRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          disabled={disabled}
          onSelect={() => onSelect?.(opt.sendValue)}
        />
      ))}
    </ChoiceList>
  );
}
