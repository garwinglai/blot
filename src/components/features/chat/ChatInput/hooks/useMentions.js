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
  // Internal shape: { assets: [{id,label}], integrations: [...], products: [...] }
  // External (returned) shape: id-arrays (see below). Internal carries label so
  // we can prune entries when the user deletes the corresponding `@label` /
  // `#label` / `/label` token from the input — without label tracking, removing
  // a mention from the text leaves a stale id in state, and the backend uses
  // the wrong (often first) selection. This is the source of the bug where
  // @-picking product A, deleting it, then @-picking product B still resolved
  // to A on submit.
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
    setSelectedMentions(prev => {
      // Dedupe by label so re-picking the same product doesn't grow the list.
      const existing = prev[mentionKey] || [];
      const without = existing.filter(m => m.label !== option.label);
      return {
        ...prev,
        [mentionKey]: [...without, { id: option.id, label: option.label }],
      };
    });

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

  // Drop mentions whose token is no longer in the input. Token shape per type
  // mirrors what selectOption inserted: `@<label>`, `#<label>`, `/<label>`.
  // Match label up to whitespace/end so a label that's a prefix of another
  // (e.g. "Snowboard" vs "Snowboard Pro") doesn't false-positive.
  const pruneMentionsFromText = useCallback((text) => {
    setSelectedMentions(prev => {
      const stillPresent = (char, label) => {
        if (!label) return false;
        const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`${char}${escaped}(?=\\s|$)`).test(text);
      };
      const nextProducts = prev.products.filter(m => stillPresent('@', m.label));
      const nextAssets = prev.assets.filter(m => stillPresent('#', m.label));
      const nextIntegrations = prev.integrations.filter(m => stillPresent('/', m.label));
      if (
        nextProducts.length === prev.products.length &&
        nextAssets.length === prev.assets.length &&
        nextIntegrations.length === prev.integrations.length
      ) return prev;
      return { products: nextProducts, assets: nextAssets, integrations: nextIntegrations };
    });
  }, []);

  // External API: id-arrays. Callers (handleSubmit, etc.) consume ids; the
  // {id,label} bookkeeping stays internal to this hook.
  const selectedMentionIds = useMemo(() => ({
    products: selectedMentions.products.map(m => m.id),
    assets: selectedMentions.assets.map(m => m.id),
    integrations: selectedMentions.integrations.map(m => m.id),
  }), [selectedMentions]);

  return {
    trigger,
    options,
    hasMore,
    highlightedIndex,
    setHighlightedIndex: setHighlightedIndexWithRef,
    selectedMentions: selectedMentionIds,
    handleInputChange,
    selectOption,
    handleKeyDown,
    resetMentions,
    pruneMentionsFromText,
  };
}
