import React from 'react';

interface SearchFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
  showFilters?: boolean;
  onToggleFilters?: () => void;
  hasActiveFilters?: boolean;
  filterAriaLabel?: string;
  children?: React.ReactNode;
}

export default function SearchFilterBar({
  search,
  onSearchChange,
  placeholder = 'Search...',
  showFilters = false,
  onToggleFilters,
  hasActiveFilters = false,
  filterAriaLabel = 'Toggle filters',
  children,
}: SearchFilterBarProps): React.JSX.Element {
  const hasFilterPanel = Boolean(onToggleFilters && children);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <svg
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
            />
          </svg>
          <input
            type="text"
            placeholder={placeholder}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pl-11 pr-9 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm focus:border-blue-500 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              ✕
            </button>
          )}
        </div>

        {hasFilterPanel && (
          <button
            type="button"
            onClick={onToggleFilters}
            aria-label={filterAriaLabel}
            aria-expanded={showFilters}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border shadow-sm transition ${
              showFilters || hasActiveFilters
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 4.5h18l-6.75 7.5v5.25l-4.5 2.25V12L3 4.5z"
              />
            </svg>
            {hasActiveFilters && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-white" />
            )}
          </button>
        )}
      </div>

      {hasFilterPanel && showFilters && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          {children}
        </div>
      )}
    </div>
  );
}
