/**
 * Hook for managing mention state (@products, #assets, /integrations)
 */

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { parseInput } from '../utils/parseInput';
import { filterOptions } from '../utils/filterOptions';

export function useMentions({ assets, integrations, products }) {
  const [trigger, setTrigger] = useState(null);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const highlightedIndexRef = useRef(-1);
  const [selectedMentions, setSelectedMentions] = useState({
    assets: [],
    integrations: [],
    products: [],
  });

  const data = useMemo(() => ({
    assets: assets || [],
    integrations: integrations || [],
    products: products || [],
  }), [assets, integrations, products]);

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
      const { options: opts } = filterOptions(parsed.type, parsed.query, data);
      const emptyAddable = opts.length === 0 && (parsed.type === 'product' || parsed.type === 'asset');
      setHighlightedIndexWithRef(opts.length > 0 || emptyAddable ? 0 : -1);
    } else {
      setTrigger(null);
      setQuery('');
    }
  }, [data]);

  const selectOption = useCallback((option, inputText, triggerIndex) => {
    // Track the mention
    const mentionKey =
      option.type === 'product' ? 'products'
        : option.type === 'asset' ? 'assets'
          : 'integrations';
    setSelectedMentions(prev => ({
      ...prev,
      [mentionKey]: [...prev[mentionKey], option.id],
    }));

    // Build new input text with mention inserted
    const prefix = inputText.slice(0, triggerIndex);
    const suffix = inputText.slice(triggerIndex + 1 + query.length);
    const triggerChar =
      option.type === 'product' ? '@'
        : option.type === 'asset' ? '#'
          : '/';
    const inserted = `${triggerChar}${option.label} `;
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
    if (!options.length) {
      if (trigger && (trigger.type === 'product' || trigger.type === 'asset') && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        return { addNew: trigger.type };
      }
      return false;
    }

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
    setSelectedMentions({ assets: [], integrations: [], products: [] });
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
