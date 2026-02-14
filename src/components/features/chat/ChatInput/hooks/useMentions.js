/**
 * Hook for managing mention state (@assets, /integrations)
 */

import { useState, useMemo, useCallback } from 'react';
import { parseInput } from '../utils/parseInput';
import { filterOptions } from '../utils/filterOptions';

export function useMentions({ assets, integrations }) {
  const [trigger, setTrigger] = useState(null);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedMentions, setSelectedMentions] = useState({
    assets: [],
    integrations: [],
  });

  const data = useMemo(() => ({
    assets: assets || [],
    integrations: integrations || [],
  }), [assets, integrations]);

  const { options, hasMore } = useMemo(() => {
    if (!trigger) return { options: [], hasMore: false };
    return filterOptions(trigger.type, query, data);
  }, [trigger, query, data]);

  const handleInputChange = useCallback((text, cursorPosition) => {
    const parsed = parseInput(text, cursorPosition);
    if (parsed.active) {
      setTrigger(parsed);
      setQuery(parsed.query);
      setHighlightedIndex(-1);
    } else {
      setTrigger(null);
      setQuery('');
    }
  }, []);

  const selectOption = useCallback((option, inputText, triggerIndex) => {
    // Track the mention (not for aspect)
    if (option.type !== 'aspect') {
      const mentionKey = option.type === 'asset' ? 'assets' : 'integrations';
      setSelectedMentions(prev => ({
        ...prev,
        [mentionKey]: [...prev[mentionKey], option.id],
      }));
    }

    // Build new input text with mention inserted
    const prefix = inputText.slice(0, triggerIndex);
    const suffix = inputText.slice(triggerIndex + 1 + query.length);
    const inserted = option.type === 'aspect'
      ? (option.insertText ?? `#${option.label}`) + ' '
      : (option.type === 'asset' ? '@' : '/') + option.label + ' ';
    const newText = `${prefix}${inserted}${suffix}`;

    // Clear trigger state
    setTrigger(null);
    setQuery('');

    return newText;
  }, [query]);

  const handleKeyDown = useCallback((e) => {
    if (!options.length) return false;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(i => (i + 1) % options.length);
      return true;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(i => (i - 1 + options.length) % options.length);
      return true;
    }
    if (e.key === 'Enter' && trigger && highlightedIndex >= 0) {
      e.preventDefault();
      return { select: options[highlightedIndex] };
    }
    if (e.key === 'Escape') {
      setTrigger(null);
      return true;
    }
    if (e.key === 'Tab' && trigger && highlightedIndex >= 0) {
      e.preventDefault();
      return { select: options[highlightedIndex] };
    }
    return false;
  }, [options, highlightedIndex, trigger]);

  const resetMentions = useCallback(() => {
    setSelectedMentions({ assets: [], integrations: [] });
  }, []);

  return {
    trigger,
    options,
    hasMore,
    highlightedIndex,
    selectedMentions,
    handleInputChange,
    selectOption,
    handleKeyDown,
    resetMentions,
  };
}
