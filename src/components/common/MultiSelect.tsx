import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
  hint?: string;
}

export interface MultiSelectProps {
  id: string;
  label: string;
  options: readonly MultiSelectOption[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  maxVisibleTags?: number;
  searchTerm?: string;
  onSearchTermChange?: (term: string) => void;
  onExternalSearch?: (term: string) => void;
  externalSearchLabel?: string;
  isExternalSearching?: boolean;
  externalSearchError?: string | null;
  externalSearchHint?: string;
}

export default function MultiSelect({
  id,
  label,
  options,
  selectedValues,
  onChange,
  placeholder = 'Select options...',
  searchable = true,
  searchPlaceholder = 'Filter options...',
  emptyMessage = 'No matching options found.',
  disabled = false,
  maxVisibleTags = 3,
  searchTerm: controlledSearchTerm,
  onSearchTermChange,
  onExternalSearch,
  externalSearchLabel = 'Search sources',
  isExternalSearching = false,
  externalSearchError = null,
  externalSearchHint,
}: MultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [internalSearchTerm, setInternalSearchTerm] = useState('');
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const generatedId = useId();
  const labelId = `${id}-label-${generatedId}`;
  const listboxId = `${id}-listbox-${generatedId}`;

  const searchTerm =
    controlledSearchTerm !== undefined
      ? controlledSearchTerm
      : internalSearchTerm;

  const setSearchTerm = (nextTerm: string) => {
    if (onSearchTermChange) {
      onSearchTermChange(nextTerm);
    } else {
      setInternalSearchTerm(nextTerm);
    }
  };

  const optionMap = useMemo(() => {
    const map = new Map<string, MultiSelectOption>();
    for (const option of options) {
      map.set(option.value, option);
    }
    return map;
  }, [options]);

  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);

  const filteredOptions = useMemo(() => {
    const trimmed = searchTerm.trim().toLowerCase();
    if (!trimmed) {
      return options;
    }
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(trimmed) ||
        option.value.toLowerCase().includes(trimmed) ||
        (option.hint ? option.hint.toLowerCase().includes(trimmed) : false)
    );
  }, [options, searchTerm]);

  useEffect(() => {
    if (!isOpen) {
      setActiveIndex(-1);
      return;
    }

    const handleOutsidePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsidePointerDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && searchable) {
      searchInputRef.current?.focus();
    }
  }, [isOpen, searchable]);

  useEffect(() => {
    if (activeIndex >= filteredOptions.length) {
      setActiveIndex(filteredOptions.length > 0 ? 0 : -1);
    }
  }, [activeIndex, filteredOptions.length]);

  const closeDropdown = (restoreFocus = false) => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const toggleOption = (value: string) => {
    if (disabled) {
      return;
    }
    if (selectedSet.has(value)) {
      onChange(selectedValues.filter((item) => item !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const removeValue = (value: string) => {
    if (disabled) {
      return;
    }
    onChange(selectedValues.filter((item) => item !== value));
  };

  const handleClearAll = () => {
    if (disabled || selectedValues.length === 0) {
      return;
    }
    onChange([]);
  };

  const focusOptionAt = (index: number) => {
    if (filteredOptions.length === 0) {
      return;
    }
    const bounded =
      ((index % filteredOptions.length) + filteredOptions.length) %
      filteredOptions.length;
    setActiveIndex(bounded);
    optionRefs.current[bounded]?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        if (!searchable && filteredOptions.length > 0) {
          setTimeout(() => focusOptionAt(0), 0);
        }
      } else if (filteredOptions.length > 0) {
        focusOptionAt(0);
      }
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closeDropdown(true);
    }
  };

  const handleSearchInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOptionAt(0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOptionAt(filteredOptions.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDropdown(true);
    } else if (event.key === 'Enter' && onExternalSearch) {
      const trimmed = searchTerm.trim();
      if (trimmed.length >= 2 && filteredOptions.length === 0) {
        event.preventDefault();
        onExternalSearch(trimmed);
      }
    }
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
    value: string
  ) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOptionAt(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (index === 0 && searchable) {
        setActiveIndex(-1);
        searchInputRef.current?.focus();
      } else {
        focusOptionAt(index - 1);
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOptionAt(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOptionAt(filteredOptions.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleOption(value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDropdown(true);
    }
  };

  const visibleSelectedValues = selectedValues.slice(0, maxVisibleTags);
  const hiddenCount = Math.max(0, selectedValues.length - maxVisibleTags);
  const canTriggerExternalSearch =
    Boolean(onExternalSearch) && searchTerm.trim().length >= 2 && !isExternalSearching;

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          id={labelId}
          htmlFor={id}
          className="block text-sm font-medium text-slate-700"
        >
          {label}
        </label>
        {selectedValues.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            disabled={disabled}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 disabled:opacity-50"
          >
            Clear ({selectedValues.length})
          </button>
        )}
      </div>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900 shadow-sm transition-colors hover:border-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
      >
        <span className="truncate">
          {selectedValues.length === 0 ? (
            <span className="text-slate-400">{placeholder}</span>
          ) : (
            <span className="font-medium text-slate-800">
              {selectedValues.length === 1
                ? (optionMap.get(selectedValues[0])?.label ?? selectedValues[0])
                : `${selectedValues.length} selected`}
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {selectedValues.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {visibleSelectedValues.map((value) => {
            const optionLabel = optionMap.get(value)?.label ?? value;
            return (
              <span
                key={value}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-medium text-indigo-800"
              >
                <span className="max-w-[160px] truncate">{optionLabel}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeValue(value)}
                  aria-label={`Remove ${optionLabel}`}
                  className="rounded-full p-0.5 text-indigo-600 hover:bg-indigo-100 hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            );
          })}
          {hiddenCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              +{hiddenCount} more
            </span>
          )}
        </div>
      )}

      {isOpen && (
        <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-slate-200 bg-white shadow-lg">
          {searchable && (
            <div className="p-2 border-b border-slate-100 space-y-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  onKeyDown={handleSearchInputKeyDown}
                  placeholder={searchPlaceholder}
                  aria-label={`Filter ${label}`}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {onExternalSearch && (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!canTriggerExternalSearch}
                    onClick={() => onExternalSearch(searchTerm.trim())}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {isExternalSearching ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{externalSearchLabel}</span>
                  </button>
                  {externalSearchHint && (
                    <span className="text-[11px] text-slate-500 truncate">
                      {externalSearchHint}
                    </span>
                  )}
                </div>
              )}

              {externalSearchError && (
                <p role="alert" className="text-xs text-rose-600">
                  {externalSearchError}
                </p>
              )}
            </div>
          )}

          <div
            id={listboxId}
            role="listbox"
            aria-labelledby={labelId}
            aria-multiselectable="true"
            className="max-h-60 overflow-y-auto py-1"
          >
            {filteredOptions.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-slate-500">
                {emptyMessage}
              </p>
            ) : (
              filteredOptions.map((option, index) => {
                const isSelected = selectedSet.has(option.value);
                const isActive = index === activeIndex;
                return (
                  <button
                    key={option.value}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => toggleOption(option.value)}
                    onKeyDown={(event) =>
                      handleOptionKeyDown(event, index, option.value)
                    }
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors focus:outline-none ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-900'
                        : isSelected
                          ? 'bg-indigo-50/60 text-slate-900'
                          : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                      <span className="truncate">{option.label}</span>
                    </span>
                    {option.hint && (
                      <span className="shrink-0 text-xs text-slate-400">
                        {option.hint}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}