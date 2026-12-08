import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  value: string | number;
  label: string;
  sublabel?: string;
  keywords?: string;
}

interface SearchableSelectProps {
  value: string | number;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Type to search...',
  disabled = false,
  ariaLabel,
  id,
  triggerRef,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((opt) => String(opt.value) === String(value) && String(value) !== ''),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.sublabel ?? ''} ${opt.keywords ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const setMenuOpen = (next: boolean) => {
    setOpen(next);
    if (next) {
      setHighlightIdx(0);
    } else {
      setQuery('');
    }
  };

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const choose = (val: string | number) => {
    onChange(String(val));
    setMenuOpen(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setMenuOpen(false);
      return;
    }
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setMenuOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filtered[highlightIdx];
      if (target) choose(target.value);
    }
  };

  return (
    <div className={`sselect${open ? ' is-open' : ''}`} ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="form-control sselect-trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => setMenuOpen(!open)}
      >
        <span className={`sselect-value${selected ? '' : ' is-placeholder'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={15} className="sselect-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="sselect-menu" role="listbox" aria-label={ariaLabel}>
          <div className="sselect-search">
            <Search size={14} className="sselect-search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              className="sselect-search-input"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlightIdx(0);
              }}
            />
            {query && (
              <button
                type="button"
                className="sselect-clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="sselect-list">
            {filtered.length === 0 ? (
              <div className="sselect-empty">No matching results found</div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = String(opt.value) === String(value) && String(value) !== '';
                const isHighlighted = idx === highlightIdx;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`sselect-option${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => choose(opt.value)}
                  >
                    <div className="sselect-opt-main">
                      <span className="sselect-opt-label">{opt.label}</span>
                      {opt.sublabel && <span className="sselect-opt-sub">{opt.sublabel}</span>}
                    </div>
                    {isSelected && <Check size={14} className="sselect-check" aria-hidden="true" />}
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
