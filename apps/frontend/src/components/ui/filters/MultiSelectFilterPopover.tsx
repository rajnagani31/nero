import React, { useCallback, useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { FilterPopover } from "@/components/ui/filters/FilterPopover";
import {
  AnalyticsErrorState,
  AnalyticsLoadingState,
} from "@/features/dashboard/components/AnalyticsStates";
import { toggleMultiSelectOption } from "@/hooks/useAnalyticsFilters";
import { cn } from "@/utils/cn";

export interface MultiSelectOption<T extends string | number> {
  value: T;
  label: string;
  badge?: string;
}

export interface MultiSelectFilterPopoverProps<T extends string | number> {
  sectionTitle: string;
  allLabel: string;
  pluralNoun: string;
  emptyMessage: string;
  options: readonly MultiSelectOption<T>[];
  selected: readonly T[];
  onChange: (next: T[]) => void;
  triggerIcon: React.ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchEmptyMessage?: string;
  loading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  widthClass?: string;
  triggerTestId?: string;
}

export function MultiSelectFilterPopover<T extends string | number>({
  sectionTitle,
  allLabel,
  pluralNoun,
  emptyMessage,
  options,
  selected,
  onChange,
  triggerIcon,
  searchable = false,
  searchPlaceholder = "Search...",
  searchEmptyMessage = "No matching options",
  loading = false,
  error = null,
  onRetry,
  widthClass = "w-64",
  triggerTestId,
}: MultiSelectFilterPopoverProps<T>) {
  const [searchQuery, setSearchQuery] = useState("");

  const allValues = useMemo(
    () => options.map((opt) => opt.value),
    [options]
  );

  const selectedSet = useMemo(() => new Set<T>(selected), [selected]);

  const isAllSelected =
    selected.length === 0 ||
    (options.length > 0 && options.every((opt) => selectedSet.has(opt.value)));

  const triggerLabel = useMemo(() => {
    if (isAllSelected) {
      return allLabel;
    }
    if (selected.length === 1) {
      const match = options.find((opt) => opt.value === selected[0]);
      if (match) {
        return match.label;
      }
      return loading ? "Loading..." : "1 selected";
    }
    return `${selected.length} ${pluralNoun}`;
  }, [isAllSelected, allLabel, selected, options, pluralNoun, loading]);

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) {
      return options;
    }
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return options.filter((opt) =>
      opt.label.toLowerCase().includes(normalizedQuery)
    );
  }, [searchable, searchQuery, options]);

  const handleToggleAll = () => {
    onChange(toggleMultiSelectOption(selected, "all", allValues));
  };

  const handleToggleOption = (value: T) => {
    onChange(toggleMultiSelectOption(selected, value, allValues));
  };

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) {
      setSearchQuery("");
    }
  }, []);

  return (
    <FilterPopover
      triggerLabel={triggerLabel}
      triggerIcon={triggerIcon}
      ariaLabel={sectionTitle}
      isActive={!isAllSelected}
      widthClass={widthClass}
      triggerTestId={triggerTestId}
      onOpenChange={handleOpenChange}
    >
      <div className="p-2.5 border-b border-[var(--greptile-border)] flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--greptile-text-muted)]">
          {sectionTitle}
        </span>
        {!isAllSelected ? (
          <button
            type="button"
            onClick={handleToggleAll}
            className="text-[11px] font-mono text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-primary)] transition-colors cursor-pointer"
          >
            Reset
          </button>
        ) : null}
      </div>

      {searchable ? (
        <div className="p-2 border-b border-[var(--greptile-border)]">
          <div className="relative flex items-center">
            <Search
              className="h-3.5 w-3.5 text-[var(--greptile-text-muted)] absolute left-2.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full h-8 pl-8 pr-7 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-canvas)] text-xs text-[var(--greptile-text-primary)] placeholder:text-[var(--greptile-text-faint)] focus:outline-none focus:border-[var(--greptile-text-muted)]"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 text-[var(--greptile-text-muted)] hover:text-[var(--greptile-text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {loading ? (
        <AnalyticsLoadingState variant="list" rows={4} />
      ) : error ? (
        <div className="p-2">
          <AnalyticsErrorState
            compact
            title={`Failed to load ${pluralNoun}`}
            message={error.message}
            onRetry={onRetry}
          />
        </div>
      ) : (
        <div className="py-1">
          <button
            type="button"
            role="checkbox"
            aria-checked={isAllSelected}
            onClick={handleToggleAll}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--greptile-text-primary)] hover:bg-[var(--greptile-card-hover)] transition-colors cursor-pointer"
          >
            <SquareCheckbox checked={isAllSelected} />
            <span className="truncate">{allLabel}</span>
          </button>

          <div className="my-1 border-t border-[var(--greptile-border)]" />

          {options.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-[var(--greptile-text-muted)]">
              {emptyMessage}
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-[var(--greptile-text-muted)]">
              {searchEmptyMessage}
            </div>
          ) : (
            <div className="max-h-[240px] overflow-y-auto">
              {filteredOptions.map((option) => {
                const isChecked =
                  isAllSelected || selectedSet.has(option.value);
                return (
                  <button
                    key={String(option.value)}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => handleToggleOption(option.value)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-[var(--greptile-text-secondary)] hover:bg-[var(--greptile-card-hover)] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <SquareCheckbox checked={isChecked} />
                      <span className="truncate font-mono text-[12px]">
                        {option.label}
                      </span>
                    </span>
                    {option.badge ? (
                      <span className="px-1.5 py-0.5 rounded-[3px] border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[10px] font-mono text-[var(--greptile-text-muted)] shrink-0">
                        {option.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </FilterPopover>
  );
}

interface SquareCheckboxProps {
  checked: boolean;
}

const SquareCheckbox: React.FC<SquareCheckboxProps> = ({ checked }) => (
  <span
    aria-hidden="true"
    className={cn(
      "inline-flex items-center justify-center w-3.5 h-3.5 rounded-none border shrink-0 transition-colors",
      checked
        ? "bg-[var(--greptile-text-primary)] border-[var(--greptile-text-primary)] text-[var(--greptile-canvas)]"
        : "bg-transparent border-[var(--greptile-text-muted)] text-transparent"
    )}
  >
    <Check className="h-2.5 w-2.5 stroke-[3]" />
  </span>
);
