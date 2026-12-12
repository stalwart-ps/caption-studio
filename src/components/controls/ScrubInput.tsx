import { useRef, useState } from 'react';
import { clamp } from '@/utils/format';

interface ScrubInputProps {
  value: number;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  unit?: string;
  onChange: (value: number) => void;
  ariaLabel?: string;
}

export function ScrubInput({
  value,
  defaultValue,
  min = -Infinity,
  max = Infinity,
  step = 1,
  precision = 0,
  unit,
  onChange,
  ariaLabel,
}: ScrubInputProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startValRef = useRef(0);
  const movedRef = useRef(false);

  const commitValue = (next: number) => {
    const rounded = Number(next.toFixed(precision));
    onChange(clamp(rounded, min, max));
  };

  const enterEditMode = () => {
    setDraftText(value.toFixed(precision));
    setIsEditing(true);
  };

  const commitEdit = () => {
    const parsed = parseFloat(draftText);
    if (!Number.isNaN(parsed)) {
      commitValue(parsed);
    }
    setIsEditing(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEditing || e.button !== 0) return;

    if (e.altKey && defaultValue !== undefined) {
      e.preventDefault();
      commitValue(defaultValue);
      return;
    }

    e.preventDefault();
    startXRef.current = e.clientX;
    startValRef.current = value;
    movedRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - startXRef.current;
    if (Math.abs(dx) > 2) {
      movedRef.current = true;
    }
    const multiplier = e.shiftKey ? 0.1 : 1;
    const next = startValRef.current + (dx / 3) * step * multiplier;
    commitValue(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!movedRef.current) {
      enterEditMode();
    }
  };

  if (isEditing) {
    return (
      <div className="flex h-[26px] w-full items-center rounded-[4px] border border-accent bg-control px-2">
        <input
          autoFocus
          type="text"
          aria-label={ariaLabel}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitEdit();
            } else if (e.key === 'Escape') {
              setIsEditing(false);
            }
          }}
          className="tabular-nums-mono w-full bg-transparent text-[12px] font-medium text-text-primary outline-none"
        />
        {unit && (
          <span className="tabular-nums-mono ml-1 shrink-0 text-[11px] text-text-muted">
            {unit}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      role="spinbutton"
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuemin={Number.isFinite(min) ? min : undefined}
      aria-valuemax={Number.isFinite(max) ? max : undefined}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={enterEditMode}
      onKeyDown={(e) => {
        const mult = e.shiftKey ? 0.1 : 1;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          commitValue(value + step * mult);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          commitValue(value - step * mult);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          enterEditMode();
        }
      }}
      className={[
        'flex h-[26px] w-full cursor-ew-resize items-center justify-between rounded-[4px] border bg-control px-2 transition-colors duration-100',
        isDragging
          ? 'border-accent bg-control-hover'
          : 'border-hairline hover:border-border-active hover:bg-control-hover',
      ].join(' ')}
      title="Drag horizontally to adjust · Shift for 0.1x precision · Alt+Click to reset · Double-click to type"
    >
      <span className="tabular-nums-mono truncate text-[12px] font-medium text-text-primary">
        {value.toFixed(precision)}
      </span>
      {unit && (
        <span className="tabular-nums-mono ml-1 shrink-0 text-[11px] text-text-muted">
          {unit}
        </span>
      )}
    </div>
  );
}
