import { useState } from "react";

export function useDraftApproval(execute, pendingAction, onSuccess) {
  const reselectIntent = pendingAction?.payload?._reselectIntent === true;
  const initialAwareness = pendingAction?.payload?._awarenessLevel ?? null;
  const [showAwarenessStep, setShowAwarenessStep] = useState(false);
  const [showIntentStep, setShowIntentStep] = useState(reselectIntent);
  const [awarenessLevel, setAwarenessLevel] = useState(initialAwareness);
  const [submittedIntent, setSubmittedIntent] = useState(null);

  const handleApprove = async (opts = {}) => {
    const payload = { ...pendingAction.payload };
    if (opts.awareness_level) payload.awareness_level = opts.awareness_level;
    if (opts.angle_id) payload.angle_id = opts.angle_id;
    if (opts.intent_label) setSubmittedIntent({ awareness: opts.awareness_level, intent: opts.intent_label });
    setShowIntentStep(false);
    const result = await execute({ ...pendingAction, payload });
    if (result) onSuccess?.(result);
  };

  const handleAwarenessConfirm = (level) => {
    setAwarenessLevel(level);
    setShowAwarenessStep(false);
    setShowIntentStep(true);
  };

  const handleIntentConfirm = (angleId, intentLabel) => {
    handleApprove({ awareness_level: awarenessLevel, angle_id: angleId, intent_label: intentLabel });
  };

  return {
    showAwarenessStep,
    setShowAwarenessStep,
    showIntentStep,
    awarenessLevel,
    submittedIntent,
    handleAwarenessConfirm,
    handleIntentConfirm,
    inStepFlow: showAwarenessStep || showIntentStep,
    backToAwareness: () => { setShowIntentStep(false); setShowAwarenessStep(true); },
  };
}
