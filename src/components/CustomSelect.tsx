import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { SelectOption } from '../types/media';

interface CustomSelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'md' | 'sm';
  minMenuWidth?: string;
  align?: 'left' | 'right';
}

export function CustomSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  minMenuWidth,
  align = 'left',
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex] ?? options[0];

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (activeIndex >= 0 && options[activeIndex]) {
          e.preventDefault();
          onChange(options[activeIndex].value);
          setOpen(false);
        }
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, activeIndex, options, onChange]);

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
      return next;
    });
  };

  const buttonClasses =
    size === 'md'
      ? 'w-full rounded-lg bg-swiss-paper dark:bg-swiss-dark-subtle border border-swiss-line-strong dark:border-swiss-dark-line-strong text-sm font-medium text-swiss-ink dark:text-swiss-dark-ink px-3 py-2'
      : 'rounded-md bg-swiss-paper dark:bg-swiss-dark-subtle border border-swiss-line dark:border-swiss-dark-line text-xs font-medium text-swiss-ink dark:text-swiss-dark-ink px-2.5 py-1.5';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        onClick={toggle}
        className={`${buttonClasses} flex items-center justify-between gap-2.5 hover:border-swiss-blue/60 dark:hover:border-swiss-dark-blue/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-swiss-blue/30 dark:focus-visible:ring-swiss-dark-blue/40 focus-visible:border-swiss-blue dark:focus-visible:border-swiss-dark-blue transition-colors whitespace-nowrap`}
      >
        <span className="truncate flex items-center gap-1.5">
          <span>{selected?.label}</span>
          {selected?.hint && (
            <span className="text-swiss-dim dark:text-swiss-dark-dim font-normal text-xs">
              ({selected.hint})
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-swiss-dim dark:text-swiss-dark-dim shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          style={{ minWidth: minMenuWidth ?? '100%' }}
          className={`absolute top-full ${
            align === 'right' ? 'right-0' : 'left-0'
          } mt-1.5 z-50 max-h-64 overflow-auto rounded-lg border border-swiss-line-strong dark:border-swiss-dark-line-strong bg-swiss-white dark:bg-swiss-dark-surface shadow-lg shadow-black/10 dark:shadow-black/40 p-1 focus:outline-none`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === activeIndex;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 cursor-pointer select-none whitespace-nowrap ${
                  size === 'md' ? 'text-sm' : 'text-xs'
                } ${
                  isSelected
                    ? 'bg-swiss-blue-soft dark:bg-swiss-dark-blue-soft text-swiss-blue dark:text-swiss-dark-ink font-semibold'
                    : isHighlighted
                    ? 'bg-swiss-subtle dark:bg-swiss-dark-subtle text-swiss-ink dark:text-swiss-dark-ink font-medium'
                    : 'text-swiss-ink dark:text-swiss-dark-ink font-medium'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span>{opt.label}</span>
                  {opt.hint && (
                    <span
                      className={`text-[11px] font-normal ${
                        isSelected
                          ? 'text-swiss-blue/80 dark:text-swiss-dark-muted'
                          : 'text-swiss-dim dark:text-swiss-dark-dim'
                      }`}
                    >
                      {opt.hint}
                    </span>
                  )}
                </span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-swiss-blue dark:text-swiss-dark-blue shrink-0" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
