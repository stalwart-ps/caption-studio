import type { ReactNode } from 'react';

interface InspectorRowProps {
  label: string;
  children: ReactNode;
}

export function InspectorRow({ label, children }: InspectorRowProps) {
  return (
    <div className="grid min-h-[26px] grid-cols-[42%_58%] items-center gap-1.5">
      <span className="truncate text-[12px] font-normal text-text-secondary" title={label}>
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
