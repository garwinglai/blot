/**
 * Hook for managing mention state (@assets, /integrations)
 */

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { parseInput } from '../utils/parseInput';
import { filterOptions } from '../utils/filterOptions';

export function useMentions({ assets, integrations }) {
  const [trigger, setTrigger] = useState(null);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const highlightedIndexRef = useRef(-1);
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

  const setHighlightedIndexWithRef = useCallback((idxOrUpdater) => {
    if (typeof idxOrUpdater === 'function') {
      const next = idxOrUpdater(highlightedIndexRef.current);
      highlightedIndexRef.current = next;
      setHighlightedIndex(next);
    } else {
      highlightedIndexRef.current = idxOrUpdater;
      setHighlightedIndex(idxOrUpdater);
    }
  }, []);

  const handleInputChange = useCallback((text, cursorPosition) => {
    const parsed = parseInput(text, cursorPosition);
    if (parsed.active) {
      setTrigger(parsed);
      setQuery(parsed.query);
      const { options: opts, hasMore: more } = filterOptions(parsed.type, parsed.query, data);
      const initial = more && opts.length > 0 ? opts.length : -1;
      setHighlightedIndexWithRef(initial);
    } else {
      setTrigger(null);
      setQuery('');
    }
  }, [data]);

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
    const inserted =
      option.type === 'aspect'
        ? (option.insertText ?? `#${option.label}`) + ' '
        : option.type === 'layout'
          ? (option.insertText ?? `~${option.id}`) + ' '
          : (option.type === 'asset' ? '@' : '/') + option.label + ' ';
    const newText = `${prefix}${inserted}${suffix}`;

    // Clear trigger state
    setTrigger(null);
    setQuery('');

    return newText;
  }, [query]);

  const totalItems = options.length + (hasMore ? 1 : 0);

  // Keep ref in sync — use ref in keydown handler to avoid stale closure when hovering
  useEffect(() => {
    highlightedIndexRef.current = highlightedIndex;
  }, [highlightedIndex]);

  const handleKeyDown = useCallback((e) => {
    if (!options.length) return false;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndexWithRef(i => (i + 1) % totalItems);
      return true;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndexWithRef(i => (i - 1 + totalItems) % totalItems);
      return true;
    }
    const currentIndex = highlightedIndexRef.current;
    if (e.key === 'Enter' && trigger) {
      e.preventDefault();
      e.stopPropagation();
      if (hasMore && (currentIndex === options.length || currentIndex < 0)) {
        return { showMore: true };
      }
      if (currentIndex >= 0) {
        return { select: options[currentIndex] };
      }
    }
    if (e.key === 'Escape') {
      setTrigger(null);
      return true;
    }
    if (e.key === 'Tab' && trigger) {
      e.preventDefault();
      if (hasMore && (currentIndex === options.length || currentIndex < 0)) {
        return { showMore: true };
      }
      if (currentIndex >= 0) {
        return { select: options[currentIndex] };
      }
    }
    return false;
  }, [options, hasMore, trigger, totalItems]);

  const resetMentions = useCallback(() => {
    setSelectedMentions({ assets: [], integrations: [] });
  }, []);

  return {
    trigger,
    options,
    hasMore,
    highlightedIndex,
    setHighlightedIndex: setHighlightedIndexWithRef,
    selectedMentions,
    handleInputChange,
    selectOption,
    handleKeyDown,
    resetMentions,
  };
}
