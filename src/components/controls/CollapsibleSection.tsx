import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface CollapsibleSectionProps {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  defaultOpen = true,
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-hairline">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-[28px] w-full items-center justify-between px-2.5 text-left transition-colors duration-100 hover:bg-control/50"
      >
        <span className="section-header">{title}</span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-text-muted" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
        )}
      </button>
      {open && <div className="flex flex-col gap-1 px-2.5 pb-2.5 pt-1">{children}</div>}
    </div>
  );
}
