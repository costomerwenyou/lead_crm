import React from 'react';

interface ComingSoonProps {
  page: string;
}

export default function ComingSoon({ page }: ComingSoonProps): React.JSX.Element {
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
        <svg
          className="h-8 w-8 text-slate-400"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.5}
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      </div>
      <h2 className="text-lg font-semibold text-slate-700">{page}</h2>
      <p className="mt-1 text-sm text-slate-400">This section is coming in a future phase.</p>
    </div>
  );
}
