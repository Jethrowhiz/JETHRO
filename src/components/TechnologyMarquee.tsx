import React from 'react';

const STACK_HIGHLIGHTS = [
  'TypeScript',
  'React',
  'Python',
  'FastAPI',
  'Node.js',
  'PostgreSQL',
  'Supabase',
  'Tailwind CSS',
  'Solidity',
  'Clarity',
  'Stacks',
  'Git & GitHub',
];

export const TechnologyMarquee: React.FC = () => {
  return (
    <div className="w-full bg-slate-50 border-y border-slate-200/90 py-3.5 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-500 font-semibold">
          Software &amp; Web3 Stack
        </span>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-[13px] font-medium text-slate-700">
          {STACK_HIGHLIGHTS.map((item) => (
            <li key={item} className="whitespace-nowrap">
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
